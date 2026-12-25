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
  const admin = (data) => call('admin/settings', data, headers)
  const second = (data) =>
    call('admin/settings', data, {
      'oai-authenticated-user-email': 'dean@example.test',
      'oai-authenticated-user-id': 'south-faculty',
      'x-noticewise-membership': 'm4',
    })
  return { call, admin, second, env, headers }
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
  const pending = await (await admin()).json()
  assert.equal(pending.waiting[0].code, student.code)
  assert.equal((await call('auth/register', { ...teacher, email: student.email })).status, 409)
  assert.equal(
    (await call('auth/register', { ...teacher, login: student.login.toUpperCase() })).status,
    409,
  )
})
test('student and faculty logins work immediately, session expiry and sign-out revoke access', async (t) => {
  const { call, admin, second, env } = setup(t)
  assert.equal((await admin(campus)).status, 200)
  for (const member of [student, teacher]) {
    assert.equal((await call('auth/register', member)).status, 201)
    const { login, password } = member
    const loginReq = (p, headers = {}) => call('auth/login', { login, password, ...p }, headers)
    assert.equal((await loginReq({ password: 'incorrect passphrase' })).status, 401)
    assert.equal((await call('auth/admin-login', { login, password })).status, 403)
    const response = await loginReq({ role: 'admin', code: 'U-0306' }, { cookie: '__Host-nwcheck=1' })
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
    assert.equal((await call('admin/settings', null, h)).status, 403)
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
test('admin credentials require appointment, grant only campus access, and revoke changed accounts', async (t) => {
  const { call, admin, headers } = setup(t)
  assert.equal((await admin(campus)).status, 200)
  const credentials = { login: 'north.admin', password: 'fixture only for campus' }
  assert.equal((await admin({ ...credentials, action: 'credentials' })).status, 200)
  assert.equal((await call('auth/login', credentials)).status, 403)
  const result = await (await call('auth/admin-login', credentials)).json()
  const h = { 'x-noticewise-session': result.token, 'x-noticewise-membership': 'm1' }
  const user = await (await call('session', null, h)).json()
  assert.equal(user.admin, true)
  assert.equal(user.operator, false)
  assert.equal(
    (await call('universities', { name: 'Third University', email: 'other@example.test' }, h)).status,
    403,
  )
  assert.equal((await call('auth/register', student)).status, 201)
  const sign = async (data) => (await call('auth/login', data)).json()
  const login = await sign(student)
  assert.ok(login.token)
  const path = 'faculty/members'
  const roster = await (await call(path, null, h)).json()
  assert.ok(!JSON.stringify(roster).includes('password'))
  const member = roster.find((r) => r.email === student.email)
  assert.equal(member.firstName, 'Maya')
  for (const id of ['m1', 'm4', 'm5']) {
    for (const action of ['delete', 'update'])
      assert.equal((await call(path, { ...member, id, action }, h)).status, 404)
  }
  const edit = { ...member, firstName: 'Tara', year: '4', login: 'tara.1', action: 'update' }
  assert.equal((await call(path, edit, h)).status, 200)
  assert.equal((await call('session', null, { 'x-noticewise-session': login.token })).status, 401)
  const changed = await sign({ login: edit.login, password: student.password })
  const after = await (await call('session', null, { 'x-noticewise-session': changed.token })).json()
  assert.equal(after.name, 'Tara Sen')
  assert.equal(after.year, '4')
  assert.equal((await call(path, { id: member.id, action: 'delete' }, h)).status, 200)
  assert.equal((await call('session', null, { 'x-noticewise-session': changed.token })).status, 401)
  assert.equal((await call('auth/login', { login: edit.login, password: student.password })).status, 401)
  assert.equal((await call('session', null, headers)).status, 200)
})
test('a campus can register before an admin and receive a single administrator later', async (t) => {
  const { call, headers } = setup(t)
  assert.equal((await call('auth/register', teacher)).status, 201)
  const login = await (await call('auth/login', teacher)).json()
  const member = await (await call('session', null, { 'x-noticewise-session': login.token })).json()
  assert.equal(member.admin, false)
  const appointment = { code: teacher.code, email: 'admin@example.test' }
  assert.equal((await call('universities', appointment, headers)).status, 201)
  const admin = await (
    await call('session', null, {
      'oai-authenticated-user-id': 'campus-admin',
      'oai-authenticated-user-email': appointment.email,
    })
  ).json()
  assert.equal(admin.universityId, member.universityId)
  assert.equal(admin.admin, true)
  assert.equal(
    (await call('universities', { ...appointment, email: 'someone@example.test' }, headers)).status,
    409,
  )
})
