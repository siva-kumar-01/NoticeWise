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
  const { env, headers, student, close } = fixture()
  t.after(close)
  const get = (path, h = headers) => handle(new Request(origin + path, { headers: h }), env)
  const send = (body, extra = {}, path = '/api/faculty/notices') =>
    handle(
      new Request(origin + path, {
        method: 'POST',
        headers: { ...headers, origin, 'Content-Type': 'application/json', ...extra },
        body: JSON.stringify(body),
      }),
      env,
    )
  return { get, send, env, headers, student }
}
test('private endpoints reject anonymous requests and unapproved identities before returning data', async (t) => {
  const { get, send, headers, env } = setup(t)
  for (const path of ['/api/notices', '/api/faculty/notices', '/api/student/notices']) {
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
  assert.equal((await session.json()).role, 'faculty')
  assert.equal((await get('/api/session', {})).status, 401)
  const unassigned = await (
    await get('/api/session', {
      'oai-authenticated-user-email': 'new@example.test',
      'oai-authenticated-user-id': 'new',
    })
  ).json()
  assert.equal(unassigned.role, 'unassigned')
  assert.equal(unassigned.university, undefined)
})
test('only same-origin JSON requests with bounded valid fields can publish', async (t) => {
  const { get, send } = setup(t)
  assert.equal((await send(draft, { origin: 'https://unrelated.example.test' })).status, 403)
  assert.equal((await send(draft, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await send({ ...draft, body: 'x'.repeat(100001) })).status, 413)
  assert.equal((await send({ ...draft, title: '' })).status, 400)
  assert.deepEqual(await (await get('/api/faculty/notices')).json(), [])
})
test('hosted source attribution, per-user storage, atomic revision conflict and version history', async (t) => {
  const { get, send, headers } = setup(t)
  const first = await send(draft)
  assert.equal(first.status, 201)
  const n = await first.json()
  assert.equal(n.source, 'Alex Rao')
  assert.equal(
    (await get('/api/faculty/notices', { ...headers, 'oai-authenticated-user-id': 'second-id' })).status,
    403,
  )
  assert.equal(
    (await send({ ...n, title: 'Override' }, { 'oai-authenticated-user-id': 'second-id' })).status,
    403,
  )
  const results = await Promise.all([
    send({ ...n, title: 'Change A' }),
    send({ ...n, title: 'Change B' }),
  ])
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
  const [current] = await (await get('/api/faculty/notices')).json()
  assert.equal(current.version, 2)
  assert.equal(current.history[0].title, draft.title)
  assert.equal((await send({ ...n, title: 'Change C' })).status, 409)
})

test('roles are mutually exclusive, including for the owner and the legacy endpoint', async (t) => {
  const { get, send, headers, student } = setup(t)
  const faculty = {
    ...headers,
    'oai-authenticated-user-email': 'faculty@example.test',
    'oai-authenticated-user-id': 'other-faculty',
    'x-noticewise-membership': 'm3',
  }
  for (const h of [headers, faculty]) {
    assert.equal((await get('/api/student/notices', h)).status, 403)
    assert.equal((await get('/api/faculty/notices', h)).status, 200)
    assert.equal((await get('/api/notices', h)).status, 403)
  }
  assert.equal((await get('/api/faculty/notices', student)).status, 403)
  assert.equal((await send({ ...draft, role: 'faculty' }, student)).status, 403)
  assert.equal((await send(draft, student, '/api/student/notices')).status, 403)
  assert.equal((await get('/api/notices', student)).status, 403)
  const record = await (await send(draft)).json()
  assert.equal((await send({ ...record, title: 'Not authorized' }, student)).status, 403)
  assert.equal((await send({ ...record, title: 'Different author' }, faculty)).status, 404)
})
test('student audience comes from the roster and inaccessible revision text stays private', async (t) => {
  const { get, send, student } = setup(t)
  const read = async () =>
    await (await get('/api/student/notices?department=Civil&year=2', student)).json()
  const hidden = await (await send({ ...draft, department: 'Civil', title: 'Civil only' })).json()
  await send({ ...draft, year: '2', title: 'Year two only' })
  assert.deepEqual(await read(), [])
  const visible = await (
    await send({ ...hidden, department: 'Computer Science', year: '3', title: 'Lab registration' })
  ).json()
  const feed = await read()
  assert.equal(feed.length, 1)
  assert.equal(feed[0].title, visible.title)
  assert.deepEqual(feed[0].history, [])
  await send({ ...visible, department: 'Mechanical' })
  assert.deepEqual(await read(), [])
})

test('two universities cannot share notices, revisions, enrollment or management access', async (t) => {
  const { get, send, headers, student } = setup(t)
  const dean = {
    ...headers,
    'oai-authenticated-user-email': 'dean@example.test',
    'oai-authenticated-user-id': 'south-faculty',
    'x-noticewise-membership': 'm4',
  }
  const lucy = {
    ...headers,
    'oai-authenticated-user-email': 'lucy@example.test',
    'oai-authenticated-user-id': 'south-student',
    'x-noticewise-membership': 'm5',
  }
  const north = await (await send({ ...draft, title: 'North only', universityId: 'south' })).json()
  await send({ ...north, title: 'North revised' })
  const south = await (await send({ ...draft, title: 'South only' }, dean)).json()
  const url = '/api/student/notices'
  const northFeed = await (await get(url + '?universityId=south', student)).json()
  const southFeed = await (await get(url, lucy)).json()
  assert.deepEqual(
    northFeed.map((n) => n.title),
    ['North revised'],
  )
  assert.equal(northFeed[0].history[0].title, 'North only')
  assert.deepEqual(
    southFeed.map((n) => n.title),
    ['South only'],
  )
  assert.equal((await get(url, { ...lucy, 'x-noticewise-membership': 'm2' })).status, 403)
  assert.equal((await send({ ...north, title: 'Edit' }, dean)).status, 404)
  assert.equal((await send({ ...south, title: 'Edit' })).status, 404)
  assert.deepEqual(
    (await (await get('/api/faculty/notices', dean)).json()).map((n) => n.id),
    [south.id],
  )
  const members = '/api/faculty/members'
  const emails = async (h) => (await (await get(members, h)).json()).map((m) => m.email)
  assert.ok(!(await emails(headers)).includes('lucy@example.test'))
  assert.ok(!(await emails(dean)).includes('student@example.test'))
  assert.equal((await get(members, lucy)).status, 403)
  assert.equal((await send({ action: 'disable', id: 'm2' }, dean, members)).status, 404)
  assert.equal((await send({ action: 'disable', id: 'm2' }, headers, members)).status, 200)
  assert.equal((await get(url, student)).status, 403)
  assert.equal((await get(url, lucy)).status, 200)
})
test('only the operator can register a campus and membership is single-role and unique', async (t) => {
  const { get, send, headers, student } = setup(t)
  const add = { name: 'East Institute', email: 'east@example.test' }
  const route = '/api/universities'
  assert.equal((await send(add, student, route)).status, 403)
  assert.equal((await send(add, headers, route)).status, 201)
  const east = { 'oai-authenticated-user-id': 'east-admin', 'oai-authenticated-user-email': add.email }
  const user = await (await get('/api/session', east)).json()
  assert.equal(user.university, add.name)
  assert.equal(user.admin, true)
  assert.equal(user.role, 'faculty')
  east['x-noticewise-membership'] = user.membership
  assert.equal((await send({ ...add, name: 'West' }, east, route)).status, 403)
  const path = '/api/faculty/members'
  assert.equal(
    (await send({ action: 'add', email: 'student@example.test', role: 'faculty' }, east, path)).status,
    409,
  )
  assert.equal(
    (await send({ action: 'add', email: 'new@example.test', role: 'student' }, east, path)).status,
    400,
  )
  assert.equal(
    (
      await send(
        { action: 'add', email: 'new@example.test', role: 'student', department: 'Civil', year: '1' },
        east,
        path,
      )
    ).status,
    200,
  )
  assert.equal(
    (await get('/api/session', { ...east, 'oai-authenticated-user-id': 'different' })).status,
    403,
  )
})
