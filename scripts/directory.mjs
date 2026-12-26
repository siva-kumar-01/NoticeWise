// Usage: node scripts/directory.mjs path/to/data/json/universities.json
// See docs/DIRECTORY.md for the source and license.
import { readFileSync, writeFileSync } from 'node:fs'
import reviewed from './directory-sources.json' with { type: 'json' }
const source = JSON.parse(readFileSync(process.argv[2], 'utf8'))
function host(raw) {
  try {
    const url = new URL(
      'https://' +
        String(raw || '')
          .trim()
          .replace(/^https?:\/*/i, ''),
    )
    const h = url.hostname
      .toLowerCase()
      .replace(/^www\d*\./, '')
      .replace(/\.$/, '')
    if (
      !/^[a-z\d-]+(?:\.[a-z\d-]+)*\.(in|org|edu|com|net|ac)$/i.test(h) ||
      /^(gmail\.com|yahoo\.com|ac\.in|edu\.in|gov\.in|nic\.in|co\.in|org\.in|res\.in|google\.com)$/.test(
        h,
      )
    )
      return ''
    return h
  } catch {
    return ''
  }
}
const rows = source.map((r) => [
  r.aisheCode,
  r.name.trim().replace(/\s+/g, ' '),
  r.stateName,
  host(r.webSite),
])
const domains = new Set(),
  shared = new Set()
for (const [, , , d] of rows) {
  if (domains.has(d)) shared.add(d)
  domains.add(d)
}
for (const r of rows) if (shared.has(r[3])) r[3] = ''
// Shared website hosts are not automatically trusted for multiple institutions.
// Each exception is reviewed per AISHE code and has a source in the repository.
const byCode = new Map(rows.map((r) => [r[0], r]))
for (const [code, [domain, kind, url]] of Object.entries(reviewed)) {
  const row = byCode.get(code)
  if (!row || row[3] || !domain || !kind || !url.startsWith('https://'))
    throw Error('Recheck directory source for ' + code)
  row[3] = domain
}
if (
  rows.length < 1000 ||
  new Set(rows.map((r) => r[0])).size !== rows.length ||
  rows.some(([code, name, state]) => !/^U-\d+$/.test(code) || !name || !state)
)
  throw Error('Review directory before importing')
rows.sort((a, b) => a[1].localeCompare(b[1], 'en-IN'))
writeFileSync(
  'hosted/universities.json',
  '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n',
)
console.log(
  rows.length,
  'institutions,',
  rows.filter((r) => r[3]).length,
  'domain suggestions,',
  new Set(rows.map((r) => r[3])).size,
  'unique hosts',
)
