import rows from './universities.json' with { type: 'json' }
import { invalid } from '../server/validation.mjs'

const directory = new Map(
  rows.map(([code, name, state, domain]) => [code, { code, name, state, domain }]),
)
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
export function matchesDomain(email, domain) {
  const host = email.split('@')[1]
  return host === domain || host.endsWith('.' + domain)
}
export function profileInsert(db, universityId, data) {
  const campus = university(data.code)
  const domain = institutional(
    String(data.domain || campus.domain)
      .trim()
      .toLowerCase(),
  )
  if (publicDirectory.some((r) => r.code !== data.code && r.domain === domain))
    invalid('This domain belongs to a different university.')
  return db
    .prepare('INSERT INTO campus_profiles (code,university_id,domain) VALUES (?,?,?)')
    .bind(campus.code, universityId, domain)
}

// Recognize a pre-directory campus such as "IIT Madras" without moving any data.
export function shortName(s) {
  return s
    .replace(/^Indian Institute of Technology,? /i, 'IIT ')
    .replace(/^National Institute of Technology,? /i, 'NIT ')
    .replace(/^Indian Institute of Management,? /i, 'IIM ')
}
export async function campusFor(db, code, email) {
  const record = university(code)
  let campus = await db.prepare('SELECT * FROM campus_profiles WHERE code=?').bind(code).first()
  const domain = campus?.domain || record.domain
  if (!domain) invalid('This university needs an email domain. Ask your administrator to set it up.')
  const host = institutional(email.split('@')[1])
  if (!matchesDomain(email, domain))
    invalid('Use your university email ending in @' + domain + ' or a university subdomain.')
  const other = await db
    .prepare("SELECT code FROM campus_profiles WHERE code<>? AND (?=domain OR ? LIKE ('%.'||domain))")
    .bind(code, host, host)
    .first()
  if (other) invalid('This domain belongs to another university.')
  if (!campus) {
    const prior = await db
      .prepare('SELECT id FROM universities WHERE name=? OR name=?')
      .bind(record.name, shortName(record.name))
      .first()
    const id = prior?.id || crypto.randomUUID()
    try {
      await db.batch([
        ...(prior
          ? []
          : [db.prepare('INSERT INTO universities(id,name) VALUES(?,?)').bind(id, record.name)]),
        profileInsert(db, id, { code, domain }),
      ])
    } catch (e) {
      if (!/unique constraint/i.test(String(e))) throw e
    }
    campus = await db.prepare('SELECT * FROM campus_profiles WHERE code=?').bind(code).first()
    if (!campus || !matchesDomain(email, campus.domain))
      invalid('Contact your university administrator about this domain.', 409)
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
