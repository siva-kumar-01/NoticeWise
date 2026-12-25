import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import { handle } from '../hosted/worker.mjs'

function setup(t) {
  const { env, headers, close } = fixture()
  t.after(close)
  const origin = 'https://noticewise.example.test'
  const call = (path, data, h = {}) =>
    handle(
      new Request(origin + '/api/' + path, {
        method: data ? 'POST' : 'GET',
        headers: { origin, 'Content-Type': 'application/json', ...h },
        body: data ? JSON.stringify(data) : undefined,
      }),
      env,
    )
  const admin = (data) => call('faculty/requests', data, headers)
  const second = (data) =>
    call('faculty/requests', data, {
      'oai-authenticated-user-email': 'dean@example.test',
      'oai-authenticated-user-id': 'south-faculty',
      'x-noticewise-membership': 'm4',
    })
  return { call, admin, second, env }
}
const campus = { code: 'U-0456', domain: 'iitm.ac.in', action: 'link' }
const student = {
  login: 'maya.20',
  password: 'a test password only!',
  firstName: 'Maya',
  lastName: 'Sen',
  role: 'student',
  email: 'maya@iitm.ac.in',
  code: campus.code,
  department: 'Computer Science',
  year: '3',
}
const teacher = { ...student, role: 'faculty', login: 'prof.jain', email: 'jain@iitm.ac.in' }
test('campus selection, email domain and role are validated before accepting a registration', async (t) => {
  const { call, admin } = setup(t)
  const rows = await (await call('directory')).json()
  assert.equal(rows.length, 1400)
  assert.equal(rows.find((r) => r.code === campus.code).domain, campus.domain)
  for (const [i, patch] of [
    { email: 'student@iitb.ac.in' },
    { email: 'student@notiitm.ac.in' },
    { email: 'a@iitm.ac.in.example.org' },
    { code: 'unknown' },
    { role: 'admin' },
    { password: 'short' },
    { year: '9' },
    { firstName: '' },
  ].entries())
    assert.equal((await call('auth/register', { ...student, login: 'user' + i, ...patch })).status, 400)
  assert.equal(
    (await call('auth/register', student, { origin: 'https://colleges.example.test' })).status,
    403,
  )
  assert.equal((await call('auth/register', student)).status, 201)
  assert.deepEqual((await (await admin()).json()).pending, [])
  const linked = await (await admin(campus)).json()
  assert.equal(linked.pending[0].login, student.login)
  assert.ok(!JSON.stringify(linked).includes('password'))
  assert.equal((await call('auth/register', { ...teacher, email: student.email })).status, 409)
  assert.equal(
    (await call('auth/register', { ...teacher, login: student.login.toUpperCase() })).status,
    409,
  )
})
test('activation is campus-specific, password logins are scoped, session expiry and sign-out revoke access', async (t) => {
  const { call, admin, second, env } = setup(t)
  assert.equal((await admin(campus)).status, 200)
  for (const member of [student, teacher]) {
    assert.equal((await call('auth/register', member)).status, 201)
    const { login, password } = member
    const loginReq = (p, headers = {}) => call('auth/login', { login, password, ...p }, headers)
    assert.equal((await loginReq({ password: 'incorrect passphrase' })).status, 401)
    assert.equal((await (await loginReq()).json()).pending, true)
    const { pending } = await (await admin()).json()
    const id = pending[0].id
    assert.equal((await second({ action: 'issue', id })).status, 404)
    assert.equal((await loginReq({ activation: 'invalid' })).status, 400)
    const issued = await (await admin({ action: 'issue', id })).json()
    assert.equal(issued.approval.email, member.email)
    const response = await loginReq(
      { activation: issued.approval.code, role: 'faculty', code: 'U-0306' },
      { cookie: '__Host-nwcheck=1' },
    )
    assert.equal(response.status, 200)
    assert.match(response.headers.get('Set-Cookie'), /Secure; HttpOnly; SameSite=Strict/)
    const h = { cookie: response.headers.get('Set-Cookie').split(';')[0] }
    const session = await (await call('session', null, h)).json()
    assert.equal(session.role, member.role)
    assert.equal(session.universityId, 'north')
    assert.equal(session.name, 'Maya Sen')
    assert.equal(session.admin, false)
    h['X-NoticeWise-Membership'] = session.membership
    assert.equal((await call(member.role + '/notices', null, h)).status, 200)
    assert.equal(
      (await call((member.role === 'student' ? 'faculty' : 'student') + '/notices', null, h)).status,
      403,
    )
    assert.equal((await call('faculty/requests', null, h)).status, 403)
    assert.equal((await call('auth/logout', {}, h)).status, 200)
    assert.equal((await call('session', null, h)).status, 401)
    const normal = await (await loginReq()).json()
    assert.ok(normal.token)
    const header = { 'x-noticewise-session': normal.token }
    assert.equal((await (await call('session', null, header)).json()).role, member.role)
    await env.DB.prepare('UPDATE login_sessions SET expires=?').bind(1).run()
    assert.equal((await call('session', null, header)).status, 401)
  }
})
test('registration throttling applies to repeated attempts for the same user ID', async (t) => {
  const { call } = setup(t)
  for (let i = 0; i < 10; i++) await call('auth/register', { ...student, login: 'limit', role: 'admin' })
  assert.equal((await call('auth/register', { ...student, login: 'limit' })).status, 429)
})
