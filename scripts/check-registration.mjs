// Run after npm run build:site. The Worker only sees temporary SQLite databases.
import { fixture } from '../tests/fixture.mjs'
import { publicDirectory as list } from '../hosted/directory.mjs'
import worker from '../.tmp/site-build/server/index.js'
import assert from 'node:assert/strict'
const pairs = []
for (let k = 0; k < list.length; k++) {
  const a = list[k]
  if (!a.domain) continue
  for (const b of list.slice(k + 1)) {
    if (!b.domain) continue
    if (a.domain === b.domain) pairs.push(['same-host', a, b])
    else if (a.name.toUpperCase() === b.name.toUpperCase()) pairs.push(['same-name', a, b])
    else if (a.domain.endsWith('.' + b.domain) || b.domain.endsWith('.' + a.domain))
      pairs.push(['nested', a, b])
  }
}
const origin = 'https://noticewise.example.test'
async function attempt(env, site, role) {
  const password = crypto.randomUUID()
  const code = site.code
  const key = role + '.' + code.toLowerCase()
  const res = await worker.fetch(
    new Request(origin + '/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({
        firstName: 'Fictional',
        lastName: 'Person',
        role,
        code,
        login: key,
        email: key + '@' + site.domain,
        password,
        year: '3',
        department: 'Computer Science',
      }),
    }),
    env,
  )
  return res.status
}
assert.ok(pairs.length >= 8)
let misses = 0
for (const [kind, x, y] of pairs) {
  for (const [a, b] of [
    [x, y],
    [y, x],
  ]) {
    const { env, close } = fixture(false)
    try {
      const status = [
        await attempt(env, a, 'student'),
        await attempt(env, b, 'student'),
        await attempt(env, a, 'faculty'),
        await attempt(env, b, 'faculty'),
      ]
      const enrolled = (
        await env.DB.prepare('SELECT count(distinct university_id) n FROM memberships').first()
      ).n
      console.log(kind, a.code, b.code, status.join('/'), 'campuses', enrolled)
      if (status.some((s) => s !== 201) || enrolled !== 2) misses++
    } finally {
      close()
    }
  }
}
console.log('Registration scenarios affected', misses, 'of', pairs.length * 2)
if (misses) process.exitCode = 1
