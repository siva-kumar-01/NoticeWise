import rows from './universities.json' with { type: 'json' }
import { invalid } from '../server/validation.mjs'

// Existing profiles keep their IDs and memberships. All new links go to the
// code-keyed table, which can distinguish campuses sharing a reviewed domain.
export const profiles =
  '(SELECT code,university_id,domain FROM campus_profiles UNION ALL SELECT code,university_id,domain FROM campus_registrations)'
const directory = new Map()
const domainCodes = new Map()
const seenNames = new Set()
const ambiguous = new Set()
for (const [code, name, state, domain] of rows) {
  if (domain) {
    if (!domainCodes.has(domain)) domainCodes.set(domain, new Set())
    domainCodes.get(domain).add(code)
  }
  for (const key of new Set([name.toLowerCase(), shortName(name).toLowerCase()])) {
    if (seenNames.has(key)) ambiguous.add(key)
    seenNames.add(key)
  }
  directory.set(code, { code, name, state, domain })
}
export function university(code) {
  const result = directory.get(code)
  if (!result) invalid('Select a university from the list.')
  return result
}
export const publicDirectory = Array.from(directory.values())

export function institutional(domain) {
  if (
    typeof domain !== 'string' ||
    domain.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ||
    /^(?:(?:gmail|googlemail|outlook|live|msn|hotmail|mail|yahoo|rediffmail|protonmail|icloud|aol|zoho|gmx)\.(?:com|in|co\.in)|proton\.me|(?:edu|ac|gov|org|co|net|nic|res)\.in)$/.test(
      domain,
    )
  )
    invalid('Use a university email domain.')
  return domain
}

// Check all directory entries before anyone registers, plus any administrator
// overrides already in the database. Only a complete DNS label can match.
function closestDomain(host) {
  for (let name = host; name.includes('.'); name = name.slice(name.indexOf('.') + 1))
    if (domainCodes.has(name)) return name
}
export async function checkCampusEmail(db, campus, email) {
  const host = institutional(email.split('@')[1])
  const domain = campus.domain
  if (!domain) invalid('This university needs an email domain. Ask your administrator to set it up.')
  if (host !== domain && !host.endsWith('.' + domain))
    invalid('Use your university email ending in @' + domain + ' or a university subdomain.')
  const match = closestDomain(host)
  const wrong = () =>
    invalid('This email domain belongs to another campus. Check your university and AISHE code.')
  if (
    match &&
    (match.length > domain.length || (match === domain && !domainCodes.get(match).has(campus.code)))
  )
    wrong()
  // A shorter parent never overrides a more specific campus. A custom domain
  // outside the snapshot can also have an explicitly configured child.
  if (host !== domain) {
    const child = await db
      .prepare(
        'SELECT code FROM ' +
          profiles +
          " WHERE length(domain)>? AND (?=domain OR ? LIKE ('%.'||domain)) LIMIT 1",
      )
      .bind(domain.length, host, host)
      .first()
    if (child) wrong()
  }
}

async function domainSettings(db, universityId, data) {
  const campus = university(data.code)
  const domain = institutional(
    String(data.domain || campus.domain)
      .trim()
      .toLowerCase(),
  )
  const codes = domainCodes.get(domain)
  const shared = codes?.has(campus.code) && codes.size > 1
  if (codes && !codes.has(campus.code)) invalid('This domain belongs to a different university.')
  if (domain !== campus.domain) {
    const parent = closestDomain(domain)
    if (
      (parent && !domainCodes.get(parent).has(campus.code)) ||
      publicDirectory.some((r) => r.code !== campus.code && r.domain.endsWith('.' + domain))
    )
      invalid('This domain overlaps another university.')
    const overlap = await db
      .prepare(
        'SELECT code FROM ' +
          profiles +
          " WHERE university_id<>? AND (domain=? OR ? LIKE ('%.'||domain) OR domain LIKE ('%.'||?)) LIMIT 1",
      )
      .bind(universityId, domain, domain, domain)
      .first()
    if (overlap) invalid('This domain overlaps a configured university.', 409)
  }
  return { domain, shared: shared ? 1 : 0 }
}
export async function profileInsert(db, universityId, data) {
  const { domain, shared } = await domainSettings(db, universityId, data)
  const prior = await db
    .prepare('SELECT code,domain FROM campus_profiles WHERE code=? OR university_id=? OR domain=?')
    .bind(data.code, universityId, domain)
    .first()
  if (prior) invalid('This university or domain is already configured.', 409)
  return db
    .prepare('INSERT INTO campus_registrations (code,university_id,domain,shared) VALUES (?,?,?,?)')
    .bind(data.code, universityId, domain, shared)
}

export async function changeDomain(db, prior, data) {
  if (!prior?.code || data.code !== prior.code || data.previousDomain !== prior.domain)
    invalid('The university has changed. Refresh and try again.', 409)
  if (!String(data.domain ?? '').trim()) invalid('Enter the university email domain.')
  const { domain, shared } = await domainSettings(db, prior.id, data)
  if (domain === prior.domain) invalid('Enter a different domain.')
  const key = [domain, prior.code, prior.id, prior.domain]
  const guard = ' WHERE code=? AND university_id=? AND domain=?'
  try {
    const results = await db.batch([
      db.prepare('UPDATE campus_profiles SET domain=?' + guard).bind(...key),
      db.prepare('UPDATE campus_registrations SET shared=?,domain=?' + guard).bind(shared, ...key),
    ])
    if (!results.some((r) => r.meta.changes === 1))
      invalid('The domain has changed. Refresh and try again.', 409)
  } catch (e) {
    if (/unique constraint/i.test(String(e))) invalid('That domain is already in use.', 409)
    throw e
  }
  return { ok: true }
}

function shortName(s) {
  return s
    .replace(/^Indian Institute of Technology,? /i, 'IIT ')
    .replace(/^National Institute of Technology,? /i, 'NIT ')
    .replace(/^Indian Institute of Management,? /i, 'IIM ')
}
function duplicate(record) {
  return ambiguous.has(record.name.toLowerCase()) || ambiguous.has(shortName(record.name).toLowerCase())
}
export function campusName(record) {
  return duplicate(record) ? record.name + ' (' + record.state + ' · ' + record.code + ')' : record.name
}
// Match only unlinked, unambiguous pre-directory rows such as "IIT Madras".
// An ambiguous legacy row needs explicit selection by the super admin.
export async function legacyUniversity(db, record) {
  if (duplicate(record)) return null
  return db
    .prepare(
      'SELECT u.id FROM universities u LEFT JOIN ' +
        profiles +
        ' c ON c.university_id=u.id WHERE c.code IS NULL AND (u.name=? OR u.name=?)',
    )
    .bind(record.name, shortName(record.name))
    .first()
}
export async function campusFor(db, code, email) {
  const record = university(code)
  const lookup = () =>
    db
      .prepare('SELECT * FROM ' + profiles + ' WHERE code=?')
      .bind(code)
      .first()
  let campus = await lookup()
  await checkCampusEmail(db, campus || record, email)
  if (!campus) {
    const prior = await legacyUniversity(db, record)
    const id = prior?.id || crypto.randomUUID()
    try {
      await db.batch([
        ...(prior
          ? []
          : [db.prepare('INSERT INTO universities(id,name) VALUES(?,?)').bind(id, campusName(record))]),
        await profileInsert(db, id, record),
      ])
    } catch (e) {
      if (!/unique constraint/i.test(String(e))) throw e
    }
    campus = await lookup()
    if (!campus) invalid('Contact your university administrator about this domain.', 409)
    await checkCampusEmail(db, campus, email)
  }
  return campus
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
