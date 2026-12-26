import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, temporary } from './fixture.mjs'
import { handle } from '../hosted/worker.mjs'

function setup(t, seed = true) {
  const { env, headers, close } = fixture(seed)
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
  return { call, env, headers }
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
test('students on a shared email domain stay in separate campuses after domain edits', async (t) => {
  const { call } = setup(t, false)
  const first = { ...student, code: 'U-1187', email: 'first@nfsu.ac.in' }
  const second = { ...student, code: 'U-0593', email: 'second@nfsu.ac.in', login: 'second.test' }
  const signIn = async (member) => {
    const r = await call('auth/login', member)
    assert.equal(r.status, 200)
    const session = { 'x-noticewise-session': (await r.json()).token }
    return (await call('session', null, session)).json()
  }
  for (const data of [first, second]) assert.equal((await call('auth/register', data)).status, 201)
  const a = await signIn(first),
    b = await signIn(second)
  assert.ok(a.universityId)
  assert.ok(b.universityId)
  assert.notEqual(a.universityId, b.universityId)
  const h = await createOwner(call)
  const rows = await (await call('super/admins', null, h)).json()
  const row = rows.find((r) => r.code === first.code)
  const patch = { ...row, action: 'domain', previousDomain: row.domain, domain: 'campus.example.test' }
  assert.equal((await call('super/admins', patch, h)).status, 200)
  assert.equal((await signIn(first)).membership, a.membership)
  assert.equal((await signIn(second)).membership, b.membership)
  const next = { ...first, login: 'next.test', email: 'third@nfsu.ac.in' }
  assert.equal((await call('auth/register', next)).status, 400)
  assert.equal(
    (await call('auth/register', { ...next, email: 'third@campus.example.test' })).status,
    201,
  )
  assert.equal((await signIn(next)).universityId, a.universityId)
})
test('campus selection, email domain and role are validated before accepting a registration', async (t) => {
  const { call } = setup(t, false)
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
  assert.equal((await call('auth/register', { ...teacher, email: student.email })).status, 409)
  assert.equal(
    (await call('auth/register', { ...teacher, login: student.login.toUpperCase() })).status,
    409,
  )
})
test('student and faculty logins work immediately, session expiry and sign-out revoke access', async (t) => {
  const { call, env } = setup(t)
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
    assert.equal((await call('super/admins', null, h)).status, 403)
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
  const { call, headers } = setup(t)
  const owner = await createOwner(call)
  const row = (await (await call('super/admins', null, owner)).json()).find((u) => u.id === 'north')
  const credentials = { login: 'north.admin', password: 'fixture only for campus' }
  assert.equal(
    (await call('super/admins', { ...row, ...credentials, action: 'save' }, owner)).status,
    200,
  )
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
  assert.equal((await call('session', null, headers)).status, 401)
})
const superPassword = 'synthetic replacement password'
async function createOwner(call) {
  const response = await call('auth/super-login', {
    login: 'superadmin',
    password: temporary,
    newPassword: superPassword,
  })
  assert.equal(response.status, 200)
  return { 'x-noticewise-session': (await response.json()).token }
}
test('super admin setup is private, one-time and independent of all campus credentials', async (t) => {
  const { call, env } = setup(t, false)
  const path = 'auth/super-login'
  const first = { login: 'superadmin', password: temporary }
  assert.equal((await call('super/admins')).status, 401)
  assert.equal((await call(path, { ...first, password: 'fabricated password' })).status, 401)
  assert.deepEqual(await (await call(path, first)).json(), { setupRequired: true })
  assert.equal((await call(path, { ...first, newPassword: temporary })).status, 400)
  const h = await createOwner(call)
  assert.equal((await call(path, first)).status, 401)
  assert.equal((await (await call('session', null, h)).json()).role, 'superadmin')
  assert.equal((await call('auth/register', { ...student, login: 'SUPERADMIN' })).status, 400)
  for (const route of ['faculty/members', 'faculty/notices', 'student/notices', 'admin/settings'])
    assert.equal((await call(route, null, { ...h, 'x-noticewise-membership': 'm1' })).status, 403)
  assert.equal(
    (await call('super/admins', { action: 'save' }, { ...h, origin: 'https://other.example.test' }))
      .status,
    403,
  )
  const next = { login: 'private.fixture', password: 'owner test replacement password' }
  assert.equal(
    (
      await call(
        'super/password',
        { password: superPassword, newLogin: next.login, newPassword: next.password },
        h,
      )
    ).status,
    200,
  )
  assert.equal((await call('session', null, h)).status, 401)
  assert.equal((await call(path, { ...first, password: superPassword })).status, 401)
  assert.equal((await call(path, { ...first, password: next.password })).status, 401)
  const sign = await call(path, next, { cookie: '__Host-nwcheck=1' })
  assert.match(sign.headers.get('Set-Cookie'), /HttpOnly; SameSite=Strict; Path=\/; Max-Age=3600/)
  const session = { cookie: sign.headers.get('Set-Cookie').split(';')[0] }
  assert.equal((await call('super/admins', null, session)).status, 200)
  await env.DB.prepare('UPDATE super_sessions SET expires=?').bind(1).run()
  assert.equal((await call('super/admins', null, session)).status, 401)
})
test('super admin can add, reset, disable, restore and delete a university login while preserving its members', async (t) => {
  const { call } = setup(t, false)
  assert.equal((await call('auth/register', teacher)).status, 201)
  const h = await createOwner(call)
  const manage = async (data) => call('super/admins', data, h)
  const list = async () => (await manage()).json()
  const [campusRow] = await list()
  assert.equal(campusRow.login, null)
  const login = { login: 'campus.head', password: 'fictional staff password' }
  assert.equal((await manage({ ...campusRow, ...login, action: 'save' })).status, 200)
  const [first] = await list()
  assert.equal(first.login, login.login)
  assert.ok(!/password|salt|digest/i.test(JSON.stringify(first)))
  const sign = async (input) => call('auth/admin-login', input)
  const oldSession = { 'x-noticewise-session': (await (await sign(login)).json()).token }
  const admin = await (await call('session', null, oldSession)).json()
  assert.equal(admin.admin, true)
  assert.equal(admin.universityId, campusRow.id)
  const reset = { login: 'new.head', password: 'different campus passphrase' }
  assert.equal((await manage({ ...first, ...reset, action: 'save' })).status, 200)
  assert.equal((await call('session', null, oldSession)).status, 401)
  assert.equal((await sign(login)).status, 401)
  assert.equal((await manage({ ...first, action: 'delete' })).status, 409)
  assert.equal((await sign(reset)).status, 200)
  for (const action of ['disable', 'enable', 'delete']) {
    assert.equal((await manage({ ...(await list())[0], action })).status, 200)
    assert.equal(
      (await sign(reset)).status,
      action === 'disable' ? 403 : action === 'enable' ? 200 : 401,
    )
  }
  const [after] = await list()
  assert.equal(after.login, null)
  assert.equal((await call('auth/login', teacher)).status, 200)
})
test('a legacy university can receive a password admin without moving the campus', async (t) => {
  const { call, env } = setup(t, false)
  await env.DB.prepare('INSERT INTO universities(id,name) VALUES(?,?)')
    .bind('original', 'IIT Madras')
    .run()
  await env.DB.prepare(
    "INSERT INTO memberships(id,university_id,role,email,admin) VALUES('legacy','original','faculty','owner@example.test',1)",
  )
    .bind()
    .run()
  const h = await createOwner(call)
  const [row] = await (await call('super/admins', null, h)).json()
  const login = { login: 'original.admin', password: 'new fictional password' }
  assert.equal(
    (await call('super/admins', { ...row, ...login, ...campus, action: 'save' }, h)).status,
    200,
  )
  const { token } = await (await call('auth/admin-login', login)).json()
  const user = await (await call('session', null, { 'x-noticewise-session': token })).json()
  assert.equal(user.membership, 'legacy')
  assert.equal(user.universityId, 'original')
  assert.ok(user.id)
})
test('an administrator can issue a first password to a legacy member and preserve authorship', async (t) => {
  const { call, env, headers } = setup(t)
  const path = 'faculty/members'
  const linked = {
    action: 'update',
    id: 'legacy',
    login: 'alum.faculty',
    password: 'local fictional passphrase',
    email: 'alum@iitm.ac.in',
    firstName: 'Anu',
    lastName: 'Das',
    role: 'faculty',
  }
  await env.DB.prepare(
    "INSERT INTO memberships(id,university_id,role,email,user_id) VALUES('legacy','north','faculty',?,'old-author')",
  )
    .bind(linked.email)
    .run()
  assert.equal((await call('auth/register', { ...teacher, email: linked.email })).status, 409)
  assert.equal((await call(path, { ...linked, password: '' }, headers)).status, 400)
  assert.equal((await call(path, linked, headers)).status, 200)
  const { token } = await (await call('auth/login', linked)).json()
  const member = await (await call('session', null, { 'x-noticewise-session': token })).json()
  assert.equal(member.id, 'old-author')
  assert.equal(member.membership, 'legacy')
  assert.equal(member.role, 'faculty')
  assert.equal(member.universityId, 'north')
  assert.equal(
    (await call(path, { ...linked, password: 'unexpected password edit' }, headers)).status,
    400,
  )
})
