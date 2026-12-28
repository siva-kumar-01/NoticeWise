import { scrypt } from '@noble/hashes/scrypt.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { invalid } from '../server/validation.mjs'
import { departments, years } from '../src/domain.mjs'
import { campusFor, emailField, profiles } from './directory.mjs'

const day = 86400000
function equalBytes(left, right) {
  if (left.length !== right.length) return false
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(left, right)
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]
  return diff === 0
}
const lifetime = day / 2
const random = (length) => bytesToHex(crypto.getRandomValues(new Uint8Array(length)))
async function hash(value) {
  return bytesToHex(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
  )
}
function passwordDigest(password, salt) {
  return scrypt(password, hexToBytes(salt), { N: 16384, r: 8, p: 5, dkLen: 32 })
}
const loginId = (input) => (typeof input === 'string' ? input.trim().toLowerCase() : '')
const name = (value) => {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > 35 ||
    /[\x00-\x1f<>]/.test(value)
  )
    invalid('Enter your first and last names (up to 35 characters each).')
  return value.trim()
}
const cookieName = '__Host-noticewise'
export const checkCookie = '__Host-nwcheck=1; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800'
const cookie = (value, age = lifetime) =>
  cookieName +
  '=' +
  value +
  '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
  (value ? age / 1000 : 0)
function readCookie(req, key) {
  return (req.headers.get('cookie') || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(key + '='))
    ?.slice(key.length + 1)
}
const sessionToken = (req) => req.headers.get('X-NoticeWise-Session') || readCookie(req, cookieName)
export const sessionDigest = (req) => hash(sessionToken(req))

export async function accountSession(request, db) {
  const token = sessionToken(request)
  if (!token) return null
  if (/^s\.[a-f0-9]{64}$/.test(token)) {
    const active = await db
      .prepare(
        'SELECT 1 FROM super_sessions s JOIN super_admin a ON s.credential_salt=a.salt WHERE s.digest=? AND s.expires>?',
      )
      .bind(await hash(token), Date.now())
      .first()
    if (!active) invalid('Sign in again.', 401)
    return { id: 'platform-owner', role: 'superadmin', name: 'Super admin' }
  }
  if (!/^[a-f0-9]{64}$/.test(token)) invalid('Sign in again.', 401)
  const row = await db
    .prepare(
      `SELECT m.*,a.first_name AS given,a.last_name AS surname,a.login,u.name AS university FROM login_sessions s JOIN accounts a ON a.id=s.account_id JOIN memberships m ON m.id=a.membership JOIN universities u ON u.id=m.university_id JOIN ${profiles} c ON c.university_id=u.id AND c.code=a.code WHERE s.digest=? AND s.expires>? AND m.active=1 AND m.role=a.role AND m.email=a.email`,
    )
    .bind(await hash(token), Date.now())
    .first()
  if (!row) invalid('Sign in again.', 401)
  return {
    id: row.user_id,
    login: row.login,
    email: row.admin ? '' : row.email,
    name: (row.given + ' ' + row.surname).trim(),
    role: row.role,
    university: row.university,
    universityId: row.university_id,
    membership: row.id,
    department: row.department,
    year: row.year,
    admin: !!row.admin,
    operator: false,
  }
}

export async function throttle(db, key, max) {
  const now = Date.now()
  const count = await db
    .prepare(
      'INSERT INTO auth_limits(bucket,attempts,expires) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING attempts',
    )
    .bind(await hash(key), now + 600000, now, now)
    .first()
  if (count.attempts > max) invalid('Too many attempts. Try again in 10 minutes.', 429)
}
async function maintain(db) {
  const now = Date.now()
  await db.batch([
    db.prepare('DELETE FROM login_sessions WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM auth_limits WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM super_sessions WHERE expires<=?').bind(now),
  ])
}
function checkLogin(login, owner = false) {
  if (!owner && login === 'superadmin') invalid('Choose a different user ID.')
  if (!/^[a-z0-9][a-z0-9._-]{3,31}$/.test(login))
    invalid(
      'User ID must be 4–32 letters, digits, dots, underscores or hyphens. Start with a letter or digit.',
    )
}
function checkCredentials(login, password, owner = false) {
  checkLogin(login, owner)
  if (typeof password !== 'string' || password.length < 12 || password.length > 128)
    invalid('Use a password of 12–128 characters.')
}
function duplicate(e) {
  if (/unique constraint/i.test(String(e)))
    invalid('That user ID or email is already registered. Sign in or use another account.', 409)
  throw e
}
async function enroll(db, env, a, create) {
  if (
    a.email === env.NOTICEWISE_OWNER_EMAIL?.trim().toLowerCase() ||
    (await db.prepare('SELECT id FROM memberships WHERE email=?').bind(a.email).first())
  )
    invalid('This email is assigned to an existing account.', 409)
  const campus = await campusFor(db, a.code, a.email)
  const membership = crypto.randomUUID()
  try {
    await db.batch([
      db
        .prepare(
          'INSERT INTO memberships(id,university_id,email,user_id,role,department,year) VALUES(?,?,?,?,?,?,?)',
        )
        .bind(
          membership,
          campus.university_id,
          a.email,
          'account:' + a.id,
          a.role,
          a.department,
          a.year,
        ),
      create
        ? create(membership)
        : db
            .prepare(
              'UPDATE accounts SET membership=?,activation_hash=NULL,activation_expires=NULL WHERE id=? AND membership IS NULL',
            )
            .bind(membership, a.id),
    ])
  } catch (e) {
    duplicate(e)
  }
}
async function signup(db, env, input, login) {
  const first = name(input.firstName),
    last = name(input.lastName)
  const email = emailField(input.email)
  const student = input.role === 'student'
  if (!student && input.role !== 'faculty') invalid('Choose Student or Faculty.')
  if (student && (!years.includes(input.year) || !departments.includes(input.department)))
    invalid('Choose a department and year.')
  const salt = random(16),
    id = crypto.randomUUID()
  const department = student ? input.department : null,
    year = student ? input.year : null
  await enroll(
    db,
    env,
    { id, email, role: input.role, department, year, code: input.code },
    (membership) => {
      const digest = bytesToHex(passwordDigest(input.password, salt))
      return db
        .prepare(
          'INSERT INTO accounts(id,login,email,first_name,last_name,code,role,department,year,salt,password_hash,created,membership) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        )
        .bind(
          id,
          login,
          email,
          first,
          last,
          input.code,
          input.role,
          department,
          year,
          salt,
          digest,
          Date.now(),
          membership,
        )
    },
  )
  return { registered: true }
}

export async function authenticate(request, env, action, input) {
  const db = env.DB
  if (action === 'logout') {
    const key = sessionToken(request)
    if (key)
      await db
        .prepare(
          key.startsWith('s.')
            ? 'DELETE FROM super_sessions WHERE digest=?'
            : 'DELETE FROM login_sessions WHERE digest=?',
        )
        .bind(await hash(key))
        .run()
    return { data: { ok: true }, cookie: cookie('') }
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Enter your account details.')
  const login = loginId(input.login)
  const owner = action === 'super-login'
  checkCredentials(login, input.password, owner)
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) await throttle(db, action + '-ip:' + ip, action === 'register' ? 30 : 100)
  await throttle(db, action + '-id:' + login, action === 'register' ? 5 : 10)
  await maintain(db)
  if (owner) return superLogin(request, env, input, login)
  if (action === 'register') return { data: await signup(db, env, input, login) }
  const a = await db.prepare('SELECT * FROM accounts WHERE login=?').bind(login).first()
  const attempt = passwordDigest(input.password, a?.salt || '00'.repeat(16))
  if (!a || !equalBytes(attempt, hexToBytes(a.password_hash)))
    invalid('Incorrect user ID or password.', 401)
  if (!a.membership && action === 'login') await enroll(db, env, a)
  const token = random(32)
  const insert = await db
    .prepare(
      `INSERT INTO login_sessions(digest,account_id,expires) SELECT ?,a.id,? FROM accounts a JOIN memberships m ON m.id=a.membership JOIN ${profiles} c ON c.university_id=m.university_id WHERE a.id=? AND m.active=1 AND m.admin=? AND a.salt=? AND a.login=? AND a.code=c.code AND m.role=a.role AND m.email=a.email`,
    )
    .bind(
      await hash(token),
      Date.now() + lifetime,
      a.id,
      action === 'admin-login' ? 1 : 0,
      a.salt,
      login,
    )
    .run()
  if (!insert.meta.changes) invalid('Account unavailable. Contact your university administrator.', 403)
  await db
    .prepare('DELETE FROM auth_limits WHERE bucket=?')
    .bind(await hash(action + '-id:' + login))
    .run()
  // Some embedded browsers block cookies. In that case the tab holds the session only in memory.
  if (readCookie(request, '__Host-nwcheck') !== '1') return { data: { ok: true, token } }
  return { data: { ok: true }, cookie: cookie(token) }
}

export function loginFields(input, requirePassword) {
  const login = loginId(input.login)
  const changing = requirePassword || (input.password !== '' && input.password !== undefined)
  if (!changing) {
    checkLogin(login)
    return { login }
  }
  checkCredentials(login, input.password)
  const salt = random(16)
  return { login, salt, digest: bytesToHex(passwordDigest(input.password, salt)) }
}

const ownerRow = (db) =>
  db.prepare('SELECT salt,password_hash,login_digest FROM super_admin WHERE id=1').first()
const ownerPasswordMatches = (record, password) =>
  equalBytes(passwordDigest(password, record.salt), hexToBytes(record.password_hash))

async function superLogin(request, env, input, login) {
  const db = env.DB
  const denied = () => invalid('Incorrect user ID or password.', 401)
  const current = await ownerRow(db)
  const correctId = current?.login_digest
    ? equalBytes(hexToBytes(await hash(login)), hexToBytes(current.login_digest))
    : login === 'superadmin'
  let salt = current?.salt
  if (!current) {
    // The bootstrap secret is random, independent of the user's permanent password.
    // Once the singleton exists this branch cannot be used again.
    if (!correctId) denied()
    const verifier = env.NOTICEWISE_SUPER_ADMIN_BOOTSTRAP
    if (
      !/^[0-9a-f]{64}$/.test(verifier || '') ||
      !equalBytes(hexToBytes(await hash(input.password)), hexToBytes(verifier))
    )
      denied()
    if (input.newPassword === undefined) return { data: { setupRequired: true } }
    checkCredentials(login, input.newPassword, true)
    if (input.newPassword === input.password) invalid('Choose a different permanent password.')
    salt = random(16)
    const created = await db
      .prepare('INSERT INTO super_admin(id,salt,password_hash) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING')
      .bind(salt, bytesToHex(passwordDigest(input.newPassword, salt)))
      .run()
    if (!created.meta.changes) invalid('Setup already completed. Log in again.', 409)
  } else if (!ownerPasswordMatches(current, input.password) || !correctId) denied()
  const token = 's.' + random(32)
  const created = await db
    .prepare(
      'INSERT INTO super_sessions(digest,expires,credential_salt) SELECT ?,?,salt FROM super_admin WHERE id=1 AND salt=?',
    )
    .bind(await hash(token), Date.now() + 3600000, salt)
    .run()
  if (!created.meta.changes) denied()
  await db
    .prepare('DELETE FROM auth_limits WHERE bucket=?')
    .bind(await hash('super-login-id:' + login))
    .run()
  if (readCookie(request, '__Host-nwcheck') !== '1') return { data: { ok: true, token } }
  return { data: { ok: true }, cookie: cookie(token, 3600000) }
}

export async function changeSuperPassword(db, input) {
  checkCredentials('superadmin', input?.password, true)
  const nextId = loginId(input.newLogin)
  if (nextId) checkLogin(nextId, true)
  if (input.newPassword !== undefined && input.newPassword !== '') {
    checkCredentials('superadmin', input.newPassword, true)
    if (input.password === input.newPassword) invalid('Choose a different new password.')
  }
  await throttle(db, 'super-password-change', 10)
  const current = await ownerRow(db)
  if (!current || !ownerPasswordMatches(current, input.password))
    invalid('Current password is incorrect.')
  const nextDigest = nextId ? await hash(nextId) : current.login_digest
  if (
    !input.newPassword &&
    (!nextId || nextDigest === (current.login_digest || (await hash('superadmin'))))
  )
    invalid('Enter a different user ID or a new password.')
  const salt = random(16)
  const [change] = await db.batch([
    db
      .prepare('UPDATE super_admin SET salt=?,password_hash=?,login_digest=? WHERE id=1 AND salt=?')
      .bind(
        salt,
        bytesToHex(passwordDigest(input.newPassword || input.password, salt)),
        nextDigest,
        current.salt,
      ),
    db.prepare('DELETE FROM super_sessions WHERE credential_salt=?').bind(current.salt),
  ])
  if (!change.meta.changes) invalid('Credentials changed. Log in again.', 409)
  return { data: { ok: true }, cookie: cookie('') }
}
