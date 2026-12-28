import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { createHash } from 'node:crypto'
import { fixture } from './fixture.mjs'
import { handle } from '../hosted/worker.mjs'
import { dispatchMail } from '../hosted/email.mjs'

const origin = 'https://noticewise.example.test'
const oneDay = 86400000
const start = Date.parse('2026-01-10T05:00:00Z')
function setup(t) {
  const { env, close } = fixture()
  t.after(close)
  env.DB.prepare('INSERT INTO email_sender_health VALUES(1,?)').bind(Date.now()).run()
  const key = crypto.randomUUID()
  env.NOTICEWISE_MAIL_TOKEN_SHA256 = createHash('sha256').update(key).digest('hex')
  const sender = new Request(origin + '/api/reminders/run', {
    method: 'POST',
    headers: { 'x-noticewise-mail': key },
  })
  const call = (i, data, path = 'email', headers = {}) =>
    handle(
      new Request(origin + '/api/' + path, {
        method: data ? 'POST' : 'GET',
        headers: {
          origin,
          'content-type': 'application/json',
          ...(i
            ? { 'x-noticewise-membership': 'm' + i, 'x-noticewise-session': String(i).repeat(64) }
            : {}),
          ...headers,
        },
        body: data ? JSON.stringify(data) : undefined,
      }),
      env,
    )
  const tick = (n, offset = 0) => dispatchMail(env, sender, start + n * oneDay + offset)
  const enable = async (i) => {
    const status = await (await call(i, { action: 'start' })).json()
    assert.equal(status.status, 'pending')
    const msg = await tick(0, -3600000 * 2)
    assert.equal(msg.action, 'confirm')
    const link = () => call(null, { action: 'confirm', key: msg.key }, 'reminders/link')
    assert.equal((await link()).status, 200)
    assert.equal((await link()).status, 410)
    assert.equal((await (await call(i)).json()).status, 'on')
  }
  const add = async (changes = {}) => {
    const n = {
      id: crypto.randomUUID(),
      version: 1,
      created: new Date(start).toISOString(),
      recipients: 'cohort',
      department: 'Computer Science',
      year: '3',
      title: 'Confidential example',
      due: '',
      ...changes,
    }
    await env.DB.prepare("INSERT INTO notice_versions VALUES('local-test-owner',?,?,?,'north')")
      .bind(n.id, n.version, JSON.stringify(n))
      .run()
    return n
  }
  const update = (i, n, change) =>
    call(i, { action: 'progress', changes: [{ id: n.id, version: n.version, ...change }] })
  return { call, tick, enable, env, sender, add, update }
}
test('a private sender check never claims a queued recipient and stale polls stop new opt-ins', async (t) => {
  const { env, call, sender } = setup(t)
  await call(2, { action: 'start' })
  await env.DB.prepare('UPDATE email_sender_health SET last_poll=0').bind().run()
  const check = new Request(sender)
  check.headers.set('x-noticewise-check', 'self')
  assert.deepEqual(await (await handle(check, env)).json(), { action: 'test', days: [1, 3, 5, 7, 10] })
  assert.equal((await (await call(3)).json()).available, false)
  assert.equal((await call(3, { action: 'start' })).status, 400)
  assert.equal((await call(3, {}, 'reminders/run', { 'x-noticewise-check': 'self' })).status, 401)
  assert.equal((await (await handle(sender, env)).json()).to, 'student@example.test')
  assert.equal((await (await call(3)).json()).available, true)
})
test('email opt-in has its own consent, sender authentication, origin and session checks', async (t) => {
  const { call, sender, env } = setup(t)
  const on = { action: 'start', email: 'unrelated@example.test' }
  assert.equal((await call(null, on)).status, 401)
  assert.equal((await call(1, on)).status, 403)
  assert.equal((await call(2, on, 'email', { origin: 'https://other.test' })).status, 403)
  assert.equal((await call(2, on, 'email', { 'x-noticewise-membership': 'm5' })).status, 403)
  assert.equal((await call(2, {}, 'reminders/run')).status, 401)
  assert.equal((await call(2, on)).status, 200)
  const r = await handle(sender, env)
  assert.match(r.headers.get('cache-control'), /no-store/)
  const msg = await r.json()
  assert.equal(msg.to, 'student@example.test')
  assert.equal(msg.action, 'confirm')
  assert.deepEqual(await (await handle(sender, env)).json(), { more: false })
  await env.DB.prepare('UPDATE email_reminders SET confirm_until=1').bind().run()
  assert.equal((await call(null, { action: 'confirm', key: msg.key }, 'reminders/link')).status, 410)
  assert.equal((await call(2, on)).status, 200)
  assert.equal((await call(2, on)).status, 429)
  delete env.NOTICEWISE_MAIL_TOKEN_SHA256
  assert.equal((await handle(sender, env)).status, 401)
  assert.equal((await (await call(3)).json()).available, false)
  assert.equal((await call(3, on)).status, 400)
})
test('unread notices batch into one private reminder on India days 1, 3, 5, 7 and 10 only', async (t) => {
  const { add, enable, tick, call } = setup(t)
  for (const i of [2, 3, 5]) await enable(i)
  await add()
  await add()
  const days = []
  for (let d = 0; d <= 11; d++) {
    assert.equal((await tick(d, -2 * 3600000)).to, undefined)
    const jobs = await Promise.all([tick(d), tick(d)])
    for (const job of jobs.filter((j) => j.to)) {
      assert.equal(job.to, 'student@example.test')
      assert.deepEqual(Object.keys(job).sort(), ['action', 'key', 'to'])
      assert.equal(job.action, 'remind')
      days.push(d)
    }
    assert.equal((await tick(d)).to, undefined)
  }
  assert.deepEqual(days, [1, 3, 5, 7, 10])
  assert.equal((await call(2, { action: 'stop' })).status, 200)
})
test('read, completion, undo, deadline revisions, retargeting and opt-out change eligibility', async (t) => {
  const { add, enable, tick, call, update, env } = setup(t)
  await enable(2)
  await enable(5)
  const n = await add({ due: '2026-03-01T12:00:00.000Z' })
  const plain = await add()
  assert.equal((await update(5, n, { read: true })).status, 409)
  assert.equal((await update(2, plain, { read: true })).status, 200)
  assert.equal((await update(2, n, { read: true })).status, 200)
  assert.equal((await tick(1)).to, 'student@example.test')
  await update(2, n, { done: true })
  assert.equal((await tick(3)).to, undefined)
  await update(2, n, { done: false })
  assert.equal((await tick(5)).to, 'student@example.test')
  await update(2, n, { done: true })
  const newer = await add({
    ...n,
    version: 2,
    created: new Date(start + 6 * oneDay).toISOString(),
    due: '2026-04-01T12:00:00.000Z',
  })
  assert.equal((await update(2, n, { read: true })).status, 409)
  await update(2, newer, { read: true })
  const notice = await tick(7)
  assert.equal(notice.to, 'student@example.test')
  await add({ ...newer, year: '2', version: 3 })
  assert.equal((await tick(9)).to, undefined)
  await call(null, { action: 'stop', key: notice.key }, 'reminders/link')
  assert.equal((await (await call(2)).json()).status, 'off')
  assert.equal((await env.DB.prepare('SELECT COUNT(*) n FROM reminder_progress').first()).n, 0)
})
test('faculty receive only incoming messages and suspended members are excluded', async (t) => {
  const { enable, add, tick, env, update } = setup(t)
  await enable(2)
  await enable(3)
  const n = await add({ recipients: 'faculty' })
  await add()
  await env.DB.prepare("UPDATE memberships SET active=0 WHERE id='m2'").bind().run()
  assert.equal((await tick(1)).to, 'faculty@example.test')
  assert.equal((await tick(1)).to, undefined)
  await update(3, n, { read: true })
  assert.equal((await tick(3)).to, undefined)
})
test('private Apps Script checks quota, sends only fixed messages and releases its lock', () => {
  const jobs = ['confirm', 'remind'].map((action) => ({
    to: 'member@example.test',
    key: crypto.randomUUID(),
    action,
  }))
  const delivered = []
  let released = 0,
    requests = 0,
    quota = 2
  const context = {
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {
          released++
        },
      }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => crypto.randomUUID() }) },
    MailApp: {
      getRemainingDailyQuota: () => quota,
      sendEmail: (msg) => {
        delivered.push(msg)
        quota--
      },
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        assert.equal(url, 'https://noticewise.endlesshazelnut.chatgpt.site/api/reminders/run')
        assert.equal(options.followRedirects, false)
        requests++
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(jobs.shift()) }
      },
    },
  }
  runInNewContext(
    readFileSync('scripts/NoticeWiseMail.gs', 'utf8') + '\nsendNoticeWiseMail(); sendNoticeWiseMail()',
    context,
  )
  assert.equal(released, 2)
  assert.equal(requests, 2)
  assert.equal(delivered.length, 2)
  assert.match(delivered[0].body, /#reminders\/confirm\//)
  assert.match(delivered[1].body, /#reminders\/stop\//)
  assert.equal(delivered[1].name, 'NoticeWise')
})

test('the live check addresses the script owner only and trigger setup is repeatable', () => {
  const sent = [],
    triggers = [],
    headers = []
  const code = readFileSync('scripts/NoticeWiseMail.gs', 'utf8')
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => crypto.randomUUID() }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'sender@example.test' }) },
    UrlFetchApp: {
      fetch: (_, options) => {
        const check = options.headers['X-NoticeWise-Check']
        headers.push(check)
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify(check ? { action: 'test', days: [1, 3, 5, 7, 10] } : { more: false }),
        }
      },
    },
    MailApp: { sendEmail: (msg) => sent.push(msg), getRemainingDailyQuota: () => 10 },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      newTrigger: (handler) => ({
        timeBased: () => ({
          everyMinutes: (n) => ({
            create: () => {
              assert.equal(n, 10)
              triggers.push({ getHandlerFunction: () => handler })
            },
          }),
        }),
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  }
  runInNewContext(code + '\ntestNoticeWise();startNoticeWise();startNoticeWise()', context)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, 'sender@example.test')
  assert.match(sent[0].body, /1, 3, 5, 7, 10/)
  assert.deepEqual(headers, ['self', 'self', undefined, 'self', undefined])
  assert.equal(triggers.length, 1)
  context.UrlFetchApp.fetch = () => ({ getResponseCode: () => 403 })
  assert.throws(() => runInNewContext(code + '\ntestNoticeWise()', { ...context }), /HTTP 403/)
  assert.equal(sent.length, 1)
})
