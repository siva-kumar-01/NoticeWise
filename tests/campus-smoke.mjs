import assert from 'node:assert/strict'
import sharp from 'sharp'
import { fixture, temporary } from './fixture.mjs'
import worker from '../.tmp/site-build/server/index.js'
const { env, close } = fixture(false)
const origin = 'https://campus.example.test'
let requests = 0
async function call(route, body, headers = {}, status = 200) {
  const res = await worker.fetch(
    new Request(origin + '/api/' + route, {
      headers: { origin, 'content-type': 'application/json', ...headers },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
  )
  requests++
  assert.match(res.headers.get('cache-control'), /no-store/)
  const data = await res.json()
  assert.equal(res.status, status, route + ' ' + (data.error || 'status mismatch'))
  return data
}
async function asset(route, type) {
  const res = await worker.fetch(new Request(origin + route), env)
  assert.equal(res.status, 200, route)
  assert.ok(res.headers.get('content-type').includes(type), route)
  return Buffer.from(await res.arrayBuffer())
}
const example = 'random test ' + crypto.randomUUID()
const password = () => crypto.randomUUID()
const session = (data) => ({ 'x-noticewise-session': data.token })
async function signIn(details, admin = false) {
  const h = session(await call('auth/' + (admin ? 'admin-' : '') + 'login', details))
  const who = await call('session', null, h)
  assert.equal(who.admin, admin)
  assert.ok(who.membership)
  assert.equal(who.login, details.login)
  h['x-noticewise-membership'] = who.membership
  return { h, who }
}
try {
  const manifest = JSON.parse(await asset('/manifest.webmanifest', 'manifest'))
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'))
  for (const icon of manifest.icons) {
    const meta = await sharp(await asset(icon.src, 'image/png')).metadata()
    assert.equal(meta.width + 'x' + meta.height, icon.sizes)
  }
  const sw = (await asset('/sw.js', 'javascript')).toString()
  assert.ok(sw.includes('noticewise-'))
  console.log('PASS manifest, 3 icon sizes and service worker delivery')
  const catalog = await call('directory')
  assert.equal(new Set(catalog.map((u) => u.code)).size, 1400)
  const owner = session(
    await call('auth/super-login', { login: 'superadmin', password: temporary, newPassword: example }),
  )
  assert.equal((await call('session', null, owner)).role, 'superadmin')
  async function campus(code, label) {
    const { domain } = catalog.find((row) => row.code === code)
    const credentials = { login: label + '.dean', password: password() }
    await call('super/admins', { action: 'save', code, domain, ...credentials }, owner)
    const admin = await signIn(credentials, true)
    async function register(name, role = 'student', department = 'Computer Science', year = '3') {
      const details = { login: label + '.' + name, password: password() }
      await call(
        'auth/register',
        {
          firstName: 'Fictional',
          lastName: 'Tester',
          code,
          role,
          department,
          year,
          email: name + '@' + domain,
          ...details,
        },
        {},
        201,
      )
      const account = await signIn(details)
      assert.equal(account.who.role, role)
      assert.equal(account.who.universityId, admin.who.universityId)
      return account
    }
    return {
      admin,
      register,
      faculty: await register('staff', 'faculty'),
      student: await register('learner'),
    }
  }
  const a = await campus('U-0456', 'first')
  const b = await campus('U-0306', 'second')
  const otherDept = await a.register('civil', 'student', 'Civil')
  const otherYear = await a.register('junior', 'student', 'Computer Science', '2')
  assert.notEqual(a.admin.who.universityId, b.admin.who.universityId)
  console.log(
    'PASS 2 campuses, 9 independent accounts including 2 identical cohorts, correct automatic login roles',
  )
  const body = {
    title: 'Fictional general notice',
    category: 'General',
    summary: 'Temporary local QA',
    body: 'For a test only.',
    department: 'All',
    year: 'All',
    important: false,
    due: '',
  }
  const publish = (who, extra = {}, status = 201) =>
    call('faculty/notices', { ...body, ...extra }, who.h, status)
  const feed = (who) => call(who.who.role + '/notices', null, who.h)
  const all = await publish(a.admin)
  assert.equal(all.recipients, 'both')
  const staff = await publish(a.admin, { recipients: 'faculty', title: 'Faculty only' })
  const students = await publish(a.admin, { recipients: 'students', title: 'All students' })
  const narrow = { recipients: 'cohort', category: 'Events', department: 'Computer Science', year: '3' }
  const cohort = await publish(a.admin, { ...narrow, title: 'Only this group' })
  const general = await publish(a.faculty)
  assert.equal(general.recipients, 'students')
  const lesson = await publish(a.faculty, { ...narrow, title: 'One class' })
  const testAudience = async (who, ...allowed) => {
    const rows = await feed(who)
    assert.deepEqual(rows.map((n) => n.id).sort(), allowed.map((n) => n.id).sort())
    return rows
  }
  await testAudience(a.student, all, students, cohort, general, lesson)
  await testAudience(otherDept, all, students, general)
  await testAudience(otherYear, all, students, general)
  await testAudience(a.admin, all, staff, students, cohort, general, lesson)
  const received = await testAudience(a.faculty, all, staff, lesson, general)
  assert.ok(received.filter((n) => n.byAdmin).every((n) => n.incoming && !n.canEdit))
  for (const member of [b.admin, b.student, b.faculty]) await testAudience(member)
  console.log('PASS campus, department, year and role filters for all six announcements')
  const remove = (who, n, status = 200) =>
    call('admin/delete-notice', { id: n.id, version: n.version }, who.h, status)
  const reminder = await publish(a.admin, {
    ...narrow,
    kind: 'reminder',
    due: '2028-06-05T12:30:00.000Z',
    reminderLead: 60,
  })
  await publish(b.admin, { ...reminder, title: 'Different campus' }, 404)
  await remove(b.admin, reminder, 404)
  const revised = await publish(a.admin, {
    ...reminder,
    reminderLead: 180,
    due: '2028-06-06T12:30:00.000Z',
  })
  await remove(a.admin, reminder, 409)
  await publish(a.admin, { ...reminder, title: 'Older copy' }, 409)
  const copy = (await feed(a.student)).find((n) => n.id === reminder.id)
  assert.equal(copy.history.length, 1)
  assert.equal(copy.history[0].reminderLead, 60)
  assert.equal(copy.reminderLead, 180)
  assert.equal(copy.due, revised.due)
  for (const other of [b.admin, b.student, b.faculty, otherDept, otherYear])
    assert.ok(!(await feed(other)).some((n) => n.id === reminder.id))
  await remove(a.admin, revised)
  assert.ok(!(await feed(a.student)).some((n) => n.id === reminder.id))
  const roster = await call('faculty/members', null, a.admin.h)
  const match = roster.find((row) => row.login === otherDept.who.login)
  assert.ok(match)
  await call('faculty/members', { ...match, action: 'delete' }, b.admin.h, 404)
  await call('session', null, otherDept.h)
  await call('faculty/members', { ...match, action: 'delete' }, a.admin.h)
  await call('session', null, otherDept.h, 401)
  await call('session', null, b.student.h)
  console.log(
    'PASS isolated reminder update, revision and deletion, stale writes, account deletion and session revocation',
  )
  console.log('PASS ' + requests + ' local API requests on the release Worker, each with no-store')
} finally {
  close()
}
