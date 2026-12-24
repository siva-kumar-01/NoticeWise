import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import { handle } from '../hosted/worker.mjs'
const origin = 'https://noticewise.example.test'
const draft = {
  title: 'Course workshop',
  source: 'Untrusted',
  body: 'Meet in the lab.',
  summary: 'Meet in the lab.',
  category: 'Events',
  department: 'All',
  year: 'All',
  due: '',
  important: false,
}
function setup(t) {
  const { env, headers, close } = fixture()
  t.after(close)
  const get = (path, h = headers) => handle(new Request(origin + path, { headers: h }), env)
  const send = (body, extra = {}) =>
    handle(
      new Request(origin + '/api/notices', {
        method: 'POST',
        headers: { ...headers, origin, 'Content-Type': 'application/json', ...extra },
        body: JSON.stringify(body),
      }),
      env,
    )
  return { get, send, env, headers }
}
test('private endpoints reject anonymous requests and unapproved identities before returning data', async (t) => {
  const { get, send, headers, env } = setup(t)
  for (const path of ['/', '/sw.js', '/api/session', '/api/notices']) {
    assert.equal((await get(path, {})).status, 401)
    assert.equal(
      (await get(path, { ...headers, 'oai-authenticated-user-email': 'other@example.test' })).status,
      403,
    )
  }
  assert.equal(
    (await send({ ...draft, role: 'owner' }, { 'oai-authenticated-user-email': 'other@example.test' }))
      .status,
    403,
  )
  const session = await get('/api/session')
  assert.match(session.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await session.json(), { id: 'local-test-owner', name: 'Alex Rao', role: 'owner' })
  delete env.NOTICEWISE_OWNER_EMAIL
  assert.equal((await get('/api/session')).status, 403)
})
test('only same-origin JSON requests with bounded valid fields can publish', async (t) => {
  const { get, send } = setup(t)
  assert.equal((await send(draft, { origin: 'https://unrelated.example.test' })).status, 403)
  assert.equal((await send(draft, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await send({ ...draft, body: 'x'.repeat(100001) })).status, 413)
  assert.equal((await send({ ...draft, title: '' })).status, 400)
  assert.deepEqual(await (await get('/api/notices')).json(), [])
})
test('hosted source attribution, per-user storage, atomic revision conflict and version history', async (t) => {
  const { get, send, headers } = setup(t)
  const first = await send(draft)
  assert.equal(first.status, 201)
  const n = await first.json()
  assert.equal(n.source, 'Alex Rao')
  assert.deepEqual(
    await (await get('/api/notices', { ...headers, 'oai-authenticated-user-id': 'second-id' })).json(),
    [],
  )
  assert.equal(
    (await send({ ...n, title: 'Override' }, { 'oai-authenticated-user-id': 'second-id' })).status,
    404,
  )
  const results = await Promise.all([
    send({ ...n, title: 'Change A' }),
    send({ ...n, title: 'Change B' }),
  ])
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
  const [current] = await (await get('/api/notices')).json()
  assert.equal(current.version, 2)
  assert.equal(current.history[0].title, draft.title)
  assert.equal((await send({ ...n, title: 'Change C' })).status, 409)
})
