import { departments, years } from '../src/domain.mjs'
import { invalid } from '../server/validation.mjs'
import { emailField, checkCampusEmail, profiles } from './directory.mjs'
import { loginFields } from './accounts.mjs'

function constraint(error) {
  if (/unique constraint/i.test(String(error)))
    invalid('Unable to register this name or email. Check for an existing assignment.', 409)
  throw error
}
async function changeMember(db, user, data, env) {
  const adding = data.action === 'add'
  const id = adding ? crypto.randomUUID() : String(data.id)
  const key = [id, user.universityId]
  const guard = 'id=? AND university_id=? AND admin=0'
  const member = adding
    ? null
    : await db
        .prepare('SELECT * FROM memberships WHERE ' + guard)
        .bind(...key)
        .first()
  if (!adding && !member) invalid('Membership not found.', 404)
  const where = 'membership IN (SELECT id FROM memberships WHERE ' + guard + ')'
  if (data.action === 'delete') {
    const results = await db.batch([
      db
        .prepare(
          'DELETE FROM login_sessions WHERE account_id IN (SELECT id FROM accounts WHERE ' + where + ')',
        )
        .bind(...key),
      db.prepare('DELETE FROM accounts WHERE ' + where).bind(...key),
      db.prepare('DELETE FROM memberships WHERE ' + guard).bind(...key),
    ])
    if (!results[2].meta.changes) invalid('Member no longer exists.', 404)
    return
  }
  const email = emailField(data.email)
  if (email === env.NOTICEWISE_OWNER_EMAIL?.trim().toLowerCase()) invalid('This address is reserved.')
  const campus = await db
    .prepare('SELECT code,domain FROM ' + profiles + ' WHERE university_id=?')
    .bind(user.universityId)
    .first()
  if (!campus) invalid('Connect the university directory before adding members.')
  if (email !== member?.email) await checkCampusEmail(db, campus, email)
  if (!['student', 'faculty'].includes(data.role)) invalid('Choose a valid role.')
  const student = data.role === 'student'
  if (student && (!departments.includes(data.department) || !years.includes(data.year)))
    invalid('Choose a valid department and year.')
  const first = String(data.firstName || '').trim(),
    last = String(data.lastName || '').trim()
  if (!first || !last || first.length > 35 || last.length > 35 || /[<>\x00-\x1f]/.test(first + last))
    invalid('Enter first and last names, up to 35 characters each.')
  const account = adding
    ? null
    : await db
        .prepare('SELECT login FROM accounts WHERE ' + where)
        .bind(...key)
        .first()
  if (account && data.password) invalid('This member already has a password.')
  const { login, salt, digest } = loginFields(data, !account)
  const fields = [
    first,
    last,
    email,
    data.role,
    student ? data.department : null,
    student ? data.year : null,
  ]
  try {
    const principal = 'account:' + crypto.randomUUID()
    const queries = adding
      ? [
          db
            .prepare(
              'INSERT INTO memberships(first_name,last_name,email,role,department,year,id,university_id,user_id) VALUES(?,?,?,?,?,?,?,?,?)',
            )
            .bind(...fields, ...key, principal),
        ]
      : [
          db
            .prepare(
              'DELETE FROM login_sessions WHERE account_id IN (SELECT id FROM accounts WHERE ' +
                where +
                ')',
            )
            .bind(...key),
          db
            .prepare(
              'UPDATE memberships SET first_name=?,last_name=?,email=?,role=?,department=?,year=?,user_id=COALESCE(user_id,?) WHERE ' +
                guard,
            )
            .bind(...fields, principal, ...key),
        ]
    // Preserve the member's original author identity while issuing their first password.
    if (member && (member.email !== email || member.role !== data.role))
      queries.push(db.prepare('DELETE FROM email_reminders WHERE ' + where).bind(...key))
    queries.push(
      account
        ? db
            .prepare(
              'UPDATE accounts SET login=?,first_name=?,last_name=?,email=?,role=?,department=?,year=? WHERE ' +
                where,
            )
            .bind(login, ...fields, ...key)
        : db
            .prepare(
              'INSERT INTO accounts(id,login,first_name,last_name,email,role,department,year,code,salt,password_hash,created,membership) SELECT ?,?,first_name,last_name,email,role,department,year,?,?,?,?,id FROM memberships WHERE ' +
                guard,
            )
            .bind(crypto.randomUUID(), login, campus.code, salt, digest, Date.now(), ...key),
    )
    const result = await db.batch(queries)
    if (!result.at(-1).meta.changes) invalid('Membership no longer available.', 409)
  } catch (e) {
    constraint(e)
  }
}

export async function manage(env, user, data) {
  if (!user.admin || user.role !== 'faculty') invalid('Access denied.', 403)
  const db = env.DB
  if (['add', 'update', 'delete'].includes(data?.action)) await changeMember(db, user, data, env)
  else if (data?.action === 'disable' || data?.action === 'enable') {
    const update = db
      .prepare('UPDATE memberships SET active=? WHERE university_id=? AND id=? AND admin=0')
      .bind(data.action === 'enable' ? 1 : 0, user.universityId, String(data.id))
    const [result] = await db.batch([
      update,
      ...(data.action === 'disable'
        ? [
            db
              .prepare(
                'DELETE FROM email_reminders WHERE membership IN (SELECT id FROM memberships WHERE university_id=? AND id=? AND admin=0)',
              )
              .bind(user.universityId, String(data.id)),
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
      'SELECT m.id,CASE WHEN m.admin=1 THEN NULL ELSE m.email END AS email,m.role,m.admin,m.department,m.year,m.active,COALESCE(a.first_name,m.first_name) AS firstName,COALESCE(a.last_name,m.last_name) AS lastName,a.login,a.created FROM memberships m LEFT JOIN accounts a ON a.membership=m.id WHERE m.university_id=? ORDER BY m.admin DESC,m.email',
    )
    .bind(user.universityId)
    .all()
  return results
}
