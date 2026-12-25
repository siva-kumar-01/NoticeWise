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
