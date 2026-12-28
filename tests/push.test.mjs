import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { fixture } from './fixture.mjs'
import { handle } from '../hosted/worker.mjs'
import { sendUpdates } from '../hosted/push.mjs'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const origin = 'https://noticewise.example.test'
const keys = () =>
  generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
function setup(t) {
  const { env, close } = fixture()
  t.after(close)
  env.NOTICEWISE_VAPID_JWK = JSON.stringify(keys())
  const call = (i, input, patch = {}, path = 'push', ctx) =>
    handle(
      new Request(origin + '/api/' + path, {
        method: input ? 'POST' : 'GET',
        headers: {
          origin,
          'content-type': 'application/json',
          ...(i
            ? { 'x-noticewise-session': String(i).repeat(64), 'x-noticewise-membership': 'm' + i }
            : {}),
          ...patch,
        },
        body: input ? JSON.stringify(input) : undefined,
      }),
      env,
      {},
      ctx,
    )
  const sub = (i) => {
    const { x, y } = keys()
    return {
      action: 'subscribe',
      endpoint: 'https://fcm.googleapis.com/fcm/send/fixture' + i,
      keys: {
        auth: randomBytes(16).toString('base64url'),
        p256dh: Buffer.concat([
          Buffer.from([4]),
          Buffer.from(x, 'base64url'),
          Buffer.from(y, 'base64url'),
        ]).toString('base64url'),
      },
    }
  }
  return { env, call, sub }
}
test('push requires a member session, valid keys, same origin and a browser relay', async (t) => {
  const { env, call, sub } = setup(t)
  const r = sub(2)
  assert.equal((await call(null, r)).status, 401)
  assert.equal((await call(1, r)).status, 403)
  assert.equal((await call(2, r, { origin: 'https://other.test' })).status, 403)
  assert.equal((await call(2, r, { 'x-noticewise-membership': 'm3' })).status, 403)
  assert.equal((await call(2, { ...r, endpoint: 'https://other.example.test/alert' })).status, 400)
  assert.equal((await call(2, { ...r, keys: {} })).status, 400)
  assert.equal((await call(2, r)).status, 200)
  const info = await (await call(2)).json()
  assert.equal(info.active, true)
  assert.equal(info.publicKey.length, 65)
  assert.deepEqual(Object.keys(info).sort(), ['active', 'available', 'publicKey'])
  assert.equal((await call(2, { action: 'remove' })).status, 200)
  assert.equal((await (await call(2)).json()).active, false)
  assert.equal((await call(2, r)).status, 200)
  assert.equal((await call(2, {}, {}, 'auth/logout')).status, 200)
  assert.equal((await env.DB.prepare('SELECT count(*) n FROM push_subscriptions').first()).n, 0)
})
test('encrypted Web Push honors campus, audience, membership and session lifetime; expired endpoints are retired', async (t) => {
  const { env, call, sub } = setup(t)
  for (const i of [2, 3, 5]) assert.equal((await call(i, sub(i))).status, 200)
  const publisher = { membership: 'm1', universityId: 'north' }
  const notice = {
    title: 'Sensitive course name',
    department: 'Computer Science',
    year: '3',
    recipients: 'cohort',
    version: 1,
  }
  const seen = []
  const send = async (url, init) => {
    const headers = new Headers(init.headers)
    seen.push({ url, headers, init })
    return new Response(null, { status: 201 })
  }
  await sendUpdates(env, publisher, notice, origin, send)
  assert.equal(seen.length, 1)
  const { url, init, headers } = seen[0]
  assert.equal(url, 'https://fcm.googleapis.com/fcm/send/fixture2')
  assert.equal(init.redirect, 'error')
  assert.equal(headers.get('content-encoding'), 'aes128gcm')
  assert.match(headers.get('authorization'), /^vapid /)
  assert.ok(init.body.byteLength > 40)
  assert.ok(!Buffer.from(init.body).includes(notice.title))
  await sendUpdates(env, publisher, { ...notice, year: '1' }, origin, send)
  assert.equal(seen.length, 1)
  await sendUpdates(env, publisher, { ...notice, recipients: 'faculty', kind: 'reminder' }, origin, send)
  assert.ok(seen[1].url.endsWith('fixture3'))
  await sendUpdates(
    env,
    publisher,
    { ...notice, recipients: 'both', department: 'All', year: 'All', version: 2 },
    origin,
    send,
  )
  assert.equal(seen.length, 4)
  assert.ok(seen.every((r) => !r.url.endsWith('fixture5')))
  await sendUpdates(env, publisher, notice, origin, async () => new Response(null, { status: 410 }))
  assert.equal((await (await call(2)).json()).active, false)
  await call(2, sub(2))
  await env.DB.prepare("UPDATE memberships SET active=0 WHERE id='m2'").bind().run()
  await env.DB.prepare("UPDATE login_sessions SET expires=1 WHERE account_id='test3'").bind().run()
  await sendUpdates(
    env,
    publisher,
    { ...notice, recipients: 'both', department: 'All', year: 'All' },
    origin,
    send,
  )
  assert.equal(seen.length, 4)
})
const probe = () => ({ action: 'test', testId: crypto.randomUUID(), delay: false })
test('a test push can only target this signed-in device, even across sessions of one account', async (t) => {
  const { env, call, sub } = setup(t)
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers['content-encoding'], 'aes128gcm')
    assert.equal(init.headers.ttl, '60')
    sent.push(url)
    return new Response(null, { status: 201 })
  })
  assert.equal((await call(null, probe())).status, 401)
  assert.equal((await call(1, probe())).status, 403)
  assert.equal((await call(2, probe(), { origin: 'https://other.test' })).status, 403)
  assert.deepEqual(await (await call(2, probe())).json(), { active: false })
  for (const i of [2, 3, 5]) await call(i, sub(i))
  await env.DB.prepare("UPDATE login_sessions SET account_id='test2' WHERE account_id='test5'")
    .bind()
    .run()
  assert.equal((await call(2, { ...probe(), endpoint: sub(3).endpoint })).status, 400)
  assert.equal((await call(2, { ...probe(), testId: 'Hello' })).status, 400)
  assert.equal((await call(2, probe(), { 'x-noticewise-membership': 'm3' })).status, 403)
  for (const i of [2, 3]) assert.deepEqual(await (await call(i, probe())).json(), { accepted: true })
  assert.deepEqual(sent, [sub(2).endpoint, sub(3).endpoint])
  for (let i = 0; i < 4; i++) assert.equal((await call(2, probe())).status, 200)
  assert.equal((await call(2, probe())).status, 429)
  assert.equal(sent.length, 6)
  assert.equal((await env.DB.prepare('SELECT count(*) n FROM notice_versions').first()).n, 0)
  await env.DB.prepare("UPDATE login_sessions SET expires=1 WHERE account_id='test2'").bind().run()
  assert.equal((await call(2, probe())).status, 401)
})
test('failed tests report relay rejection, preserve transient subscriptions and retire stale ones', async (t) => {
  const { call, sub } = setup(t)
  await call(2, sub(2))
  let response
  t.mock.method(globalThis, 'fetch', async () => {
    if (!response) throw Error('offline')
    return new Response(null, { status: response })
  })
  for (response of [0, 503, 401]) {
    assert.deepEqual(await (await call(2, probe())).json(), { accepted: false })
    assert.equal((await (await call(2)).json()).active, true)
  }
  response = 410
  assert.deepEqual(await (await call(2, probe())).json(), { active: false })
  assert.equal((await (await call(2)).json()).active, false)
})
test('delayed tests honor opt-out, logout, changed device and disabled membership before dispatch', async (t) => {
  const { call, sub, env } = setup(t)
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    sent.push(url)
    return new Response(null, { status: 201 })
  })
  let release, task
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    assert.equal(delay, 10000)
    release = fn
  })
  const ctx = {
    waitUntil: (p) => {
      task = p
    },
  }
  for (const [i, change] of [
    [2, () => {}],
    [2, () => call(2, { action: 'remove' })],
    [2, () => call(2, sub(7))],
    [3, () => call(3, {}, {}, 'auth/logout')],
    [5, () => env.DB.prepare("UPDATE memberships SET active=0 WHERE id='m5'").bind().run()],
  ]) {
    await call(i, sub(i))
    const reply = await call(i, { ...probe(), delay: true }, {}, 'push', ctx)
    assert.deepEqual(await reply.json(), { scheduled: true })
    await change()
    release()
    await task
    assert.deepEqual(sent, [sub(2).endpoint])
  }
})
test('a delivered push shows only generic text and opens the application, even without a tab', async () => {
  const handlers = {},
    messages = [],
    opened = []
  const self = {
    addEventListener: (name, fn) => (handlers[name] = fn),
    registration: { showNotification: (...a) => messages.push(a) },
    clients: { matchAll: async () => [], openWindow: (u) => opened.push(u) },
  }
  runInNewContext(readFileSync('scripts/worker.js', 'utf8'), { self })
  for (const kind of ['notice', 'revision', 'reminder', 'test']) {
    let task
    handlers.push({
      data: { json: () => ({ kind, title: 'Do not show' }) },
      waitUntil: (p) => {
        task = p
      },
    })
    await task
  }
  assert.equal(messages.length, 4)
  assert.equal(messages[3][1].tag, 'noticewise-test')
  assert.match(messages[3][1].body, /Test notification/)
  assert.ok(!JSON.stringify(messages).includes('Do not show'))
  assert.match(messages[1][1].body, /revised/)
  let pending
  handlers.notificationclick({
    notification: { close() {} },
    waitUntil: (p) => {
      pending = p
    },
  })
  await pending
  assert.deepEqual(opened, ['/'])
})
