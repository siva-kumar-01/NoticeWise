import { invalid } from '../server/validation.mjs'
import { loginFields } from './accounts.mjs'
import {
  university,
  profileInsert,
  profiles,
  legacyUniversity,
  campusName,
  changeDomain,
} from './directory.mjs'

const select = `SELECT u.id,u.name,c.code,c.domain,m.id AS adminId,m.active,
  m.admin_revision AS revision,a.login
  FROM universities u LEFT JOIN ${profiles} c ON c.university_id=u.id
  LEFT JOIN memberships m ON m.university_id=u.id AND m.admin=1
  LEFT JOIN accounts a ON a.membership=m.id`

export async function manageAdmins(db, user, input) {
  if (user.role !== 'superadmin') invalid('Access denied.', 403)
  if (input === undefined) return (await db.prepare(select + ' ORDER BY u.name').all()).results
  const action = input?.action
  if (!['save', 'disable', 'enable', 'delete', 'domain'].includes(action))
    invalid('Choose a valid action.')
  const prior = input.id
    ? await db
        .prepare(select + ' WHERE u.id=?')
        .bind(String(input.id))
        .first()
    : null
  if (input.id && !prior) invalid('University no longer exists.', 404)
  if (
    (prior?.adminId || null) !== (input.adminId || null) ||
    (prior?.revision || '') !== (input.revision || '')
  )
    invalid('The administrator has changed. Refresh and try again.', 409)
  if (action === 'domain' && prior) return changeDomain(db, prior, input)
  if (action !== 'save' && action !== 'domain' && !prior?.login)
    invalid('Choose an existing admin account.')
  const id = prior?.id || crypto.randomUUID()
  const member = prior?.adminId || crypto.randomUUID()
  const revision = crypto.randomUUID()
  const queries = []
  const query = (sql, ...params) => queries.push(db.prepare(sql).bind(...params))
  if (!prior?.code && (action === 'save' || action === 'domain')) {
    const record = university(input.code)
    const mapped = await db
      .prepare('SELECT code FROM ' + profiles + ' WHERE code=?')
      .bind(record.code)
      .first()
    if (mapped || (!prior && (await legacyUniversity(db, record))))
      invalid('Select the existing university in the list to manage its admin.', 409)
    if (!prior) query('INSERT INTO universities(id,name) VALUES(?,?)', id, campusName(record))
    queries.push(await profileInsert(db, id, input))
    if (action === 'domain') {
      try {
        await db.batch(queries)
      } catch (e) {
        if (/unique constraint/i.test(String(e)))
          invalid('This campus or domain was already configured. Refresh and try again.', 409)
        throw e
      }
      return { ok: true }
    }
  }
  if (prior?.code && input.code && prior.code !== input.code)
    invalid('Cannot move a university account.')
  const key = [member, id, revision]
  const guard = 'id=? AND university_id=? AND admin=1 AND admin_revision=?'
  const gate = queries.length
  if (!prior?.adminId) {
    // The synthetic address is an internal unique key. There is no mailbox or managed admin identity.
    query(
      `INSERT INTO memberships(id,university_id,email,user_id,role,admin,active,admin_revision)
      VALUES(?,?,?,?,'faculty',1,1,?)`,
      member,
      id,
      'admin-' + member + '@noticewise.invalid',
      'admin:' + member,
      revision,
    )
  } else {
    query(
      `UPDATE memberships SET admin_revision=?,active=?,user_id=COALESCE(user_id,?)
      WHERE ` + guard,
      revision,
      action === 'enable' ? 1 : action === 'disable' ? 0 : prior.active,
      'admin:' + member,
      member,
      id,
      prior.revision,
    )
  }
  const matches = 'membership IN (SELECT id FROM memberships WHERE ' + guard + ')'
  query(
    'DELETE FROM login_sessions WHERE account_id IN (SELECT id FROM accounts WHERE ' + matches + ')',
    ...key,
  )
  if (action === 'delete') {
    query('DELETE FROM accounts WHERE ' + matches, ...key)
    query('DELETE FROM memberships WHERE ' + guard, ...key)
  }
  if (action === 'save') {
    const { login, salt, digest } = loginFields(input, !prior?.login)
    if (prior?.login) {
      if (!salt && prior.login === login) invalid('Change the user ID or enter a new password.')
      query(
        'UPDATE accounts SET login=?,salt=COALESCE(?,salt),password_hash=COALESCE(?,password_hash) WHERE ' +
          matches,
        login,
        salt ?? null,
        digest ?? null,
        ...key,
      )
    } else {
      query(
        `INSERT INTO accounts(id,login,email,first_name,last_name,code,role,salt,password_hash,created,membership)
        SELECT ?,?,email,'University','Admin',?,'faculty',?,?,?,id FROM memberships WHERE ` + guard,
        crypto.randomUUID(),
        login,
        prior?.code || input.code,
        salt,
        digest,
        Date.now(),
        ...key,
      )
    }
  }
  try {
    const result = await db.batch(queries)
    if (!result[gate].meta.changes) invalid('The administrator has changed. Refresh and try again.', 409)
  } catch (error) {
    if (/unique constraint/i.test(String(error)))
      invalid(
        'That user ID, university or domain is already in use. Refresh and check the existing entries.',
        409,
      )
    throw error
  }
  return { ok: true }
}
