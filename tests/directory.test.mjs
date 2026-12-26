import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import {
  publicDirectory,
  campusFor,
  checkCampusEmail,
  university,
  profiles,
} from '../hosted/directory.mjs'
import { manageAdmins } from '../hosted/super.mjs'
import { manage } from '../hosted/membership.mjs'
import sources from '../scripts/directory-sources.json' with { type: 'json' }

const owner = { role: 'superadmin' }
const email = (row, sub = '') => 'test.' + row.code.toLowerCase() + '@' + sub + row.domain
function setup(t, seed = false) {
  const { env, close } = fixture(seed)
  t.after(close)
  return env.DB
}
test('all 1,400 AISHE codes resolve independently, including all 65 reviewed domains, in either order', async (t) => {
  assert.equal(publicDirectory.length, 1400)
  assert.equal(Object.keys(sources).length, 65)
  const byHost = new Map()
  for (const row of publicDirectory) {
    assert.ok(row.domain, row.code)
    if (sources[row.code]) {
      assert.equal(sources[row.code][0], row.domain)
      assert.equal(new URL(sources[row.code][2]).protocol, 'https:')
    }
    if (!byHost.has(row.domain)) byHost.set(row.domain, [])
    byHost.get(row.domain).push(row.code)
  }
  // Shared domains must be explicitly reviewed, not silently inherited from a reused URL.
  for (const codes of byHost.values())
    if (codes.length > 1) for (const code of codes) assert.ok(sources[code])
  for (const rows of [publicDirectory, [...publicDirectory].reverse()]) {
    const db = setup(t)
    const assigned = new Map()
    for (const row of rows) {
      const linked = await campusFor(db, row.code, email(row))
      assert.equal(linked.code, row.code)
      assigned.set(row.code, linked.university_id)
    }
    assert.equal(new Set(assigned.values()).size, rows.length)
    for (const row of rows) {
      const again = await campusFor(db, row.code, email(row, 'dept.'))
      assert.equal(again.university_id, assigned.get(row.code))
    }
  }
})
test('a known child host belongs to its specific campus even before onboarding', async (t) => {
  const db = setup(t)
  for (const [parent, child] of [
    ['U-0234', 'U-0749'],
    ['U-0541', 'U-1379'],
    ['U-0823', 'U-0756'],
  ]) {
    const a = university(parent),
      b = university(child)
    await assert.rejects(campusFor(db, parent, email(b, 'dept.')), (err) => err.status === 400)
    await assert.rejects(campusFor(db, child, email(a)), (err) => err.status === 400)
    const first = await campusFor(db, parent, email(a))
    const second = await campusFor(db, child, email(b))
    assert.notEqual(first.university_id, second.university_id)
    await assert.rejects(checkCampusEmail(db, first, email(b)), (err) => err.status === 400)
    await assert.rejects(
      manage(
        { DB: db },
        { role: 'faculty', admin: true, universityId: first.university_id },
        { action: 'add', email: email(b) },
      ),
      /another campus/,
    )
  }
})
test('a campus already linked under a duplicate name keeps its ID and its roster', async (t) => {
  const db = setup(t)
  const a = university('U-0747'),
    b = university('U-1382')
  await db.batch([
    db.prepare('INSERT INTO universities VALUES (?,?)').bind('original', a.name),
    db.prepare('INSERT INTO campus_profiles VALUES (?,?,?)').bind(a.code, 'original', a.domain),
    db
      .prepare(
        "INSERT INTO memberships(id,university_id,role,email) VALUES('existing','original','faculty','member@example.test')",
      )
      .bind(),
  ])
  const other = await campusFor(db, b.code, email(b))
  assert.notEqual(other.university_id, 'original')
  assert.equal((await campusFor(db, a.code, email(a))).university_id, 'original')
  assert.equal(
    (await db.prepare("SELECT university_id FROM memberships WHERE id='existing'").first())
      .university_id,
    'original',
  )
})
test('same-name and shared-domain campuses can each appoint a different admin', async (t) => {
  const db = setup(t)
  for (const code of ['U-0747', 'U-1382', 'U-0877', 'U-1041']) {
    const row = university(code)
    await manageAdmins(db, owner, {
      action: 'save',
      code,
      domain: row.domain,
      login: 'admin.' + code.toLowerCase(),
      password: crypto.randomUUID(),
    })
  }
  const admins = await manageAdmins(db, owner)
  assert.equal(new Set(admins.map((r) => r.adminId)).size, 4)
  for (const row of admins) {
    const record = university(row.code)
    const linked = await campusFor(db, row.code, email(record))
    assert.equal(row.id, linked.university_id)
  }
  await assert.rejects(
    manageAdmins(db, owner, { action: 'save', code: 'U-0747' }),
    (err) => err.status === 409,
  )
})
test('only the owner can correct a domain, reserved domains and stale changes fail', async (t) => {
  const db = setup(t, true)
  const create = { action: 'domain', code: 'U-1311', domain: 'bidar.example.test' }
  await assert.rejects(
    manageAdmins(db, { role: 'faculty', admin: true }, create),
    (err) => err.status === 403,
  )
  await assert.rejects(
    manageAdmins(db, owner, { ...create, domain: 'iitm.ac.in' }),
    (err) => err.status === 400,
  )
  await assert.rejects(
    manageAdmins(db, owner, { ...create, domain: 'dept.iitm.ac.in' }),
    (err) => err.status === 400,
  )
  await assert.rejects(
    manageAdmins(db, owner, { ...create, domain: 'gmail.com' }),
    (err) => err.status === 400,
  )
  // Both the original table and the new table support in-place corrections.
  await manageAdmins(db, owner, { ...create, domain: 'bidar.campus.test' })
  const rows = await manageAdmins(db, owner)
  for (const code of ['U-1311', 'U-0456']) {
    const row = rows.find((r) => r.code === code)
    const updated = {
      ...row,
      action: 'domain',
      previousDomain: row.domain,
      domain: code.toLowerCase() + '.university.test',
    }
    await manageAdmins(db, owner, updated)
    await assert.rejects(
      manageAdmins(db, owner, { ...updated, domain: 'different.university.test' }),
      (err) => err.status === 409,
    )
    await assert.rejects(campusFor(db, code, email(row)), (err) => err.status === 400)
    assert.equal((await campusFor(db, code, email(updated))).university_id, row.id)
    assert.equal(
      (
        await db
          .prepare('SELECT domain FROM ' + profiles + ' WHERE code=?')
          .bind(code)
          .first()
      ).domain,
      updated.domain,
    )
  }
})
