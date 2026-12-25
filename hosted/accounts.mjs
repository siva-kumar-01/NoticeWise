import { scrypt } from '@noble/hashes/scrypt.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { invalid } from '../server/validation.mjs'
import { departments, years } from '../src/domain.mjs'
import { emailField } from './membership.mjs'
import {
  university,
  profileInsert,
  publicDirectory,
  matchesDomain,
  institutional,
} from './directory.mjs'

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
function requireDomain(email, domain) {
  if (!matchesDomain(email, domain))
    invalid('Use your university email ending in @' + domain + ' or a university subdomain.')
}
const cookieName = '__Host-noticewise'
export const checkCookie = '__Host-nwcheck=1; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800'
const cookie = (value) =>
  cookieName +
  '=' +
  value +
  '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
  (value ? lifetime / 1000 : 0)
function readCookie(req, key) {
  return (req.headers.get('cookie') || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(key + '='))
    ?.slice(key.length + 1)
}
const sessionToken = (req) => req.headers.get('X-NoticeWise-Session') || readCookie(req, cookieName)

export async function accountSession(request, db) {
  const token = sessionToken(request)
  if (!token) return null
  if (!/^[a-f0-9]{64}$/.test(token)) invalid('Sign in again.', 401)
  const row = await db
    .prepare(
      'SELECT a.first_name,a.last_name,a.login,m.*,u.name AS university FROM login_sessions s JOIN accounts a ON a.id=s.account_id JOIN memberships m ON m.id=a.membership JOIN universities u ON u.id=m.university_id JOIN campus_profiles c ON c.university_id=u.id AND c.code=a.code WHERE s.digest=? AND s.expires>? AND m.active=1 AND m.role=a.role AND m.email=a.email AND m.admin=0',
    )
    .bind(await hash(token), Date.now())
    .first()
  if (!row) invalid('Sign in again.', 401)
  return {
    id: row.user_id,
    login: row.login,
    email: row.email,
    name: row.first_name + ' ' + row.last_name,
    role: row.role,
    university: row.university,
    universityId: row.university_id,
    membership: row.id,
    department: row.department,
    year: row.year,
    admin: false,
    operator: false,
  }
}

async function throttle(db, key, max) {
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
    db.prepare('DELETE FROM accounts WHERE membership IS NULL AND created<?').bind(now - 14 * day),
  ])
}
async function signup(db, env, input, login) {
  const first = name(input.firstName),
    last = name(input.lastName)
  const email = emailField(input.email)
  const campus = university(input.code)
  const student = input.role === 'student'
  if (!student && input.role !== 'faculty') invalid('Choose Student or Faculty.')
  if (student && (!years.includes(input.year) || !departments.includes(input.department)))
    invalid('Choose a department and year.')
  const host = institutional(email.split('@')[1])
  const profile = await db
    .prepare('SELECT * FROM campus_profiles WHERE code=?')
    .bind(campus.code)
    .first()
  const domain = profile?.domain || campus.domain
  if (domain) requireDomain(email, domain)
  else if (publicDirectory.some((r) => r.domain && matchesDomain(email, r.domain)))
    invalid('Choose the university matching your email address.')
  const assigned = await db
    .prepare("SELECT code FROM campus_profiles WHERE ?=domain OR ? LIKE ('%.'||domain)")
    .bind(host, host)
    .first()
  if (assigned && assigned.code !== campus.code)
    invalid('This email domain is assigned to a different university.')
  const prior = await db.prepare('SELECT * FROM memberships WHERE email=?').bind(email).first()
  if (
    email === env.NOTICEWISE_OWNER_EMAIL?.trim().toLowerCase() ||
    (prior &&
      (!prior.active ||
        prior.admin ||
        prior.role !== input.role ||
        prior.university_id !== profile?.university_id ||
        (student && (prior.year !== input.year || prior.department !== input.department))))
  )
    invalid(
      'This address cannot be registered with these details. Contact your university administrator.',
      409,
    )
  const salt = random(16)
  const digest = bytesToHex(passwordDigest(input.password, salt))
  const result = await db
    .prepare(
      'INSERT INTO accounts (id,login,email,first_name,last_name,code,role,department,year,salt,password_hash,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
    )
    .bind(
      crypto.randomUUID(),
      login,
      email,
      first,
      last,
      campus.code,
      input.role,
      student ? input.department : null,
      student ? input.year : null,
      salt,
      digest,
      Date.now(),
    )
    .run()
  if (!result.meta.changes)
    invalid('That user ID or email is already registered. Sign in or choose another user ID.', 409)
  return { pending: true, needsAdmin: !profile }
}

async function activate(db, a, secret) {
  const now = Date.now()
  if (
    !a.activation_hash ||
    a.activation_expires <= now ||
    typeof secret !== 'string' ||
    !equalBytes(hexToBytes(await hash(secret.trim().toUpperCase())), hexToBytes(a.activation_hash))
  )
    invalid('Invalid or expired activation code. Contact your university administrator.', 400)
  // Bind only a matching, active non-admin membership. A consumed code cannot bind a second identity.
  const member = crypto.randomUUID()
  const check = 'id=? AND activation_hash=? AND activation_expires>? AND membership IS NULL'
  const keys = [a.id, a.activation_hash, now]
  const results = await db.batch([
    db
      .prepare(
        'INSERT INTO memberships(id,university_id,email,user_id,role,admin,department,year) SELECT ?,c.university_id,a.email,?,a.role,0,a.department,a.year FROM accounts a JOIN campus_profiles c ON c.code=a.code WHERE a.' +
          check +
          ' ON CONFLICT(email) DO NOTHING',
      )
      .bind(member, 'account:' + a.id, ...keys),
    db
      .prepare(
        'UPDATE memberships SET user_id=? WHERE email=? AND user_id IS NULL AND active=1 AND admin=0 AND role=? AND department IS ? AND year IS ? AND university_id=(SELECT university_id FROM campus_profiles WHERE code=?) AND EXISTS(SELECT 1 FROM accounts WHERE ' +
          check +
          ')',
      )
      .bind('account:' + a.id, a.email, a.role, a.department, a.year, a.code, ...keys),
    db
      .prepare(
        'UPDATE accounts SET membership=(SELECT m.id FROM memberships m JOIN campus_profiles c ON m.university_id=c.university_id WHERE m.email=accounts.email AND c.code=accounts.code AND m.active=1 AND m.admin=0 AND m.role=accounts.role AND m.department IS accounts.department AND m.year IS accounts.year),activation_hash=NULL,activation_expires=NULL WHERE ' +
          check,
      )
      .bind(...keys),
  ])
  if (!results[2].meta.changes) invalid('Request a new activation code.', 409)
}
export async function authenticate(request, env, action, input) {
  const db = env.DB
  if (action === 'logout') {
    const key = sessionToken(request)
    if (key)
      await db
        .prepare('DELETE FROM login_sessions WHERE digest=?')
        .bind(await hash(key))
        .run()
    return { data: { ok: true }, cookie: cookie('') }
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Enter your account details.')
  const login = loginId(input.login)
  if (!/^[a-z0-9][a-z0-9._-]{3,31}$/.test(login))
    invalid(
      'User ID must be 4–32 letters, digits, dots, underscores or hyphens. Start with a letter or digit.',
    )
  if (typeof input.password !== 'string' || input.password.length > 128 || input.password.length < 12)
    invalid('Use a password of 12–128 characters.')
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) await throttle(db, action + '-ip:' + ip, action === 'register' ? 30 : 100)
  await throttle(db, action + '-id:' + login, action === 'register' ? 5 : 10)
  await maintain(db)
  if (action === 'register') return { data: await signup(db, env, input, login) }
  const a = await db.prepare('SELECT * FROM accounts WHERE login=?').bind(login).first()
  const attempt = passwordDigest(input.password, a?.salt || '00'.repeat(16))
  if (!a || !equalBytes(attempt, hexToBytes(a.password_hash)))
    invalid('Incorrect user ID or password.', 401)
  if (!a.membership) {
    if (!input.activation)
      return {
        data: { pending: true, issued: !!a.activation_hash && a.activation_expires > Date.now() },
      }
    await activate(db, a, input.activation)
  }
  const token = random(32)
  const insert = await db
    .prepare(
      'INSERT INTO login_sessions(digest,account_id,expires) SELECT ?,a.id,? FROM accounts a JOIN memberships m ON m.id=a.membership JOIN campus_profiles c ON c.university_id=m.university_id WHERE a.id=? AND m.active=1 AND m.admin=0 AND a.code=c.code AND m.role=a.role AND m.email=a.email',
    )
    .bind(await hash(token), Date.now() + lifetime, a.id)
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

export async function requests(db, user, input) {
  if (!user.admin || user.role !== 'faculty') invalid('Access denied.', 403)
  let campus = await db
    .prepare('SELECT * FROM campus_profiles WHERE university_id=?')
    .bind(user.universityId)
    .first()
  if (input?.action === 'link') {
    if (!user.operator || campus) invalid('This campus cannot be changed here.', 409)
    try {
      await profileInsert(db, user.universityId, input).run()
    } catch (e) {
      if (/unique constraint/i.test(String(e))) invalid('University or domain already linked.', 409)
      throw e
    }
    campus = await db
      .prepare('SELECT * FROM campus_profiles WHERE university_id=?')
      .bind(user.universityId)
      .first()
  }
  let approval
  if (input?.action === 'issue' || input?.action === 'reject') {
    const a = await db
      .prepare(
        'SELECT id,email,first_name,role FROM accounts WHERE id=? AND code=? AND membership IS NULL AND created>?',
      )
      .bind(String(input.id), campus?.code || '', Date.now() - 14 * day)
      .first()
    if (!a) invalid('Registration not found.', 404)
    if (input.action === 'reject') {
      await db
        .prepare('DELETE FROM accounts WHERE id=? AND code=? AND membership IS NULL')
        .bind(a.id, campus.code)
        .run()
    } else {
      requireDomain(a.email, campus.domain)
      const code = random(8).toUpperCase()
      const r = await db
        .prepare(
          'UPDATE accounts SET activation_hash=?,activation_expires=? WHERE id=? AND code=? AND membership IS NULL',
        )
        .bind(await hash(code), Date.now() + day, a.id, campus.code)
        .run()
      if (!r.meta.changes) invalid('Registration unavailable.', 409)
      approval = { email: a.email, code, role: a.role }
    }
  }
  const pending = campus
    ? (
        await db
          .prepare(
            'SELECT id,login,first_name,last_name,email,role,department,year,activation_expires FROM accounts WHERE code=? AND membership IS NULL AND created>? ORDER BY created',
          )
          .bind(campus.code, Date.now() - 14 * day)
          .all()
      ).results
    : []
  const waiting = user.operator
    ? (
        await db
          .prepare(
            'SELECT DISTINCT a.code FROM accounts a LEFT JOIN campus_profiles c ON a.code=c.code WHERE c.code IS NULL AND a.membership IS NULL AND a.created>?',
          )
          .bind(Date.now() - 14 * day)
          .all()
      ).results.map((a) => university(a.code).name)
    : []
  return { campus, pending, approval, waiting }
}
