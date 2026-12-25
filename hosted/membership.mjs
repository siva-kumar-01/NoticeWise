import { departments, years } from '../src/domain.mjs'
import { invalid } from '../server/validation.mjs'
import { university, profileInsert, matchesDomain } from './directory.mjs'

function identity(request, env) {
  const headers = request.headers
  const id = headers.get('oai-authenticated-user-id')?.trim()
  const email = headers.get('oai-authenticated-user-email')?.trim().toLowerCase()
  if (!id || !email) invalid('Sign in to NoticeWise.', 401)
  const operator = env.NOTICEWISE_OWNER_EMAIL?.trim().toLowerCase() === email
  let name = ''
  const fullName = headers.get('oai-authenticated-user-full-name')
  if (fullName && headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try {
      name = decodeURIComponent(fullName)
        .trim()
        .replace(/[\x00-\x1f]/g, '')
        .slice(0, 70)
    } catch {}
  }
  return { id, email, operator, name: name || email.split('@')[0].slice(0, 70) || 'Member' }
}

export async function principal(request, env) {
  const who = identity(request, env)
  const db = env.DB
  const member = await db
    .prepare(
      `SELECT m.*,u.name AS university FROM memberships m
 JOIN universities u ON u.id=m.university_id WHERE m.email=?`,
    )
    .bind(who.email)
    .first()
  if (!member) return { ...who, role: who.operator ? 'setup' : 'unassigned' }
  if (!member.active || (member.user_id && member.user_id !== who.id)) invalid('Access denied.', 403)
  if (!member.user_id) {
    // Bind a pre-approved email to one verified Site identity on first sign-in.
    const bound = await db
      .prepare(
        `UPDATE memberships SET user_id=? WHERE id=? AND active=1
   AND (user_id IS NULL OR user_id=?)`,
      )
      .bind(who.id, member.id, who.id)
      .run()
    if (bound.meta.changes !== 1) invalid('Access denied.', 403)
  }
  return {
    ...who,
    role: member.role,
    admin: !!member.admin,
    university: member.university,
    universityId: member.university_id,
    membership: member.id,
    department: member.department,
    year: member.year,
  }
}
export function emailField(value) {
  if (
    typeof value !== 'string' ||
    value.length > 254 ||
    !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(value.trim())
  )
    invalid('Enter a valid account email.')
  return value.trim().toLowerCase()
}

function insert(db, universityId, email, role, admin, department = null, year = null) {
  return db
    .prepare(
      'INSERT INTO memberships (id,university_id,email,role,admin,department,year) VALUES (?,?,?,?,?,?,?)',
    )
    .bind(crypto.randomUUID(), universityId, email, role, admin, department, year)
}
function constraint(error) {
  if (/unique constraint/i.test(String(error)))
    invalid('Unable to register this name or email. Check for an existing assignment.', 409)
  throw error
}
export async function register(env, user, data) {
  if (!user.operator || !['setup', 'faculty'].includes(user.role)) invalid('Access denied.', 403)
  const name = data?.code
    ? university(data.code).name
    : typeof data?.name === 'string'
      ? data.name.trim().replace(/\s+/g, ' ')
      : ''
  if (name.length < 2 || name.length > 260) invalid('Enter a university name.')
  const email = user.role === 'setup' ? user.email : emailField(data.email)
  if (user.role === 'faculty' && email === user.email)
    invalid('Choose a different university administrator.')
  const id = crypto.randomUUID()
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO universities (id,name) VALUES (?,?)').bind(id, name),
      insert(env.DB, id, email, 'faculty', 1),
      ...(data.code ? [profileInsert(env.DB, id, data)] : []),
    ])
  } catch (e) {
    constraint(e)
  }
  return { name }
}
export async function manage(env, user, data) {
  if (!user.admin || user.role !== 'faculty') invalid('Access denied.', 403)
  const db = env.DB
  if (data?.action === 'add') {
    const email = emailField(data.email)
    const campus = await db
      .prepare('SELECT domain FROM campus_profiles WHERE university_id=?')
      .bind(user.universityId)
      .first()
    if (campus && !matchesDomain(email, campus.domain))
      invalid('Use the university email domain @' + campus.domain + '.')
    const request = await db
      .prepare('SELECT id FROM accounts WHERE email=? AND membership IS NULL')
      .bind(email)
      .first()
    if (request) invalid('Use Registration requests to review pending accounts.', 409)
    if (email === env.NOTICEWISE_OWNER_EMAIL?.trim().toLowerCase()) invalid('This address is reserved.')
    if (!['faculty', 'student'].includes(data.role)) invalid('Choose one role.')
    const student = data.role === 'student'
    if (student && (!departments.includes(data.department) || !years.includes(data.year)))
      invalid('Choose a valid department and year.')
    try {
      await insert(
        db,
        user.universityId,
        email,
        data.role,
        0,
        student ? data.department : null,
        student ? data.year : null,
      ).run()
    } catch (e) {
      constraint(e)
    }
  } else if (data?.action === 'disable' || data?.action === 'enable') {
    const update = db
      .prepare('UPDATE memberships SET active=? WHERE university_id=? AND id=? AND admin=0')
      .bind(data.action === 'enable' ? 1 : 0, user.universityId, String(data.id))
    const [result] = await db.batch([
      update,
      ...(data.action === 'disable'
        ? [
            db
              .prepare(
                'DELETE FROM login_sessions WHERE account_id IN (SELECT a.id FROM accounts a JOIN memberships m ON m.id=a.membership WHERE m.university_id=? AND m.id=? AND m.admin=0)',
              )
              .bind(user.universityId, String(data.id)),
          ]
        : []),
    ])
    if (result.meta.changes !== 1) invalid('Membership not found.', 404)
  } else if (data !== undefined) invalid('Unknown membership action.')
  const { results } = await db
    .prepare(
      'SELECT id,email,role,admin,department,year,active FROM memberships WHERE university_id=? ORDER BY admin DESC,email',
    )
    .bind(user.universityId)
    .all()
  return results
}
