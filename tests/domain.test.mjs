import test from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from '../server/store.mjs'
import { analyze } from '../src/analyze.mjs'
import { answer, predict, related, latestChange } from '../src/intelligence.mjs'
import { matches, changed, upcoming, needsAlert, calendar } from '../src/domain.mjs'
const profile = { department: 'Computer Science', year: '3' }
test('audiences intersect department and year with All as wildcard', () => {
  assert.ok(matches({ department: 'All', year: '3' }, profile))
  assert.ok(!matches({ ...profile, year: '1' }, profile))
  assert.ok(!matches({ department: 'Civil', year: 'All' }, profile))
})
test('a stale edit cannot erase a revision, and an unchanged edit is rejected', () => {
  const s = openStore(':memory:')
  const current = s.list()[0]
  assert.throws(() => s.publish(current), /Make a change/)
  s.publish({ ...current, title: 'Revised date' })
  assert.throws(
    () => s.publish({ ...current, title: 'Stale' }),
    (e) => e.status === 409,
  )
  const next = s.list()[0]
  assert.equal(next.id, current.id)
  assert.equal(next.history[0].title, current.title)
  assert.equal(changed(current, next)[0].key, 'title')
  s.close()
})
test('classifier assigns familiar unseen phrases and backs off for unknown text', () => {
  assert.equal(predict('Summer internship drive for hiring'), 'Placements')
  assert.equal(predict('mid semester examination schedule'), 'Exams')
  assert.equal(predict('Xyz'), 'General')
})
test('revision matching ignores revision labels but distinguishes numbered assignments', () => {
  const list = [{ title: 'DBMS Lab Assignment 4' }]
  assert.equal(related('Revised: DBMS Lab Assignment 4 deadline', list), list[0])
  assert.equal(related('DBMS Lab Assignment 5', list), undefined)
  assert.equal(related('Lab', list), undefined)
})
test('a deadline answer reports a change from the most recent version', () => {
  const s = openStore(':memory:')
  const n = s.list().find((n) => n.id === 'dbms')
  assert.match(latestChange(n), /Deadline changed from/)
  assert.match(answer('When is DBMS due?', [n], {}).message, /DBMS Lab Assignment 4 is due/)
  s.close()
})
test('extraction prefers submission deadline to circular date and suggests audience', () => {
  const r = analyze(
    'Subject: Project assignment\nDate: May 5, 2028\nComputer Science Year 3 students must submit by May 9, 2028 at 5 PM.',
    new Date(2028, 3, 1),
  )
  assert.equal(r.fields.title, 'Project assignment')
  assert.equal(r.fields.department, profile.department)
  assert.equal(r.fields.year, '3')
  assert.equal(r.dates.length, 2)
  assert.equal(new Date(r.fields.due).getDate(), 9)
  assert.equal(new Date(r.fields.due).getHours(), 17)
})
test('relative deadlines and unknown deadlines', () => {
  const now = new Date(2028, 2, 5, 13, 0)
  const result = analyze('Report due tomorrow.', now)
  assert.equal(new Date(result.fields.due).getDate(), 6)
  assert.equal(result.dates[0].assumed, true)
  assert.equal(analyze('Please bring a pen').fields.due, '')
})
test('an extension uses the new date and retains both options for review', () => {
  const r = analyze('The deadline has been extended from December 5, 2027 to December 10, 2027 at 5 PM.')
  assert.equal(r.dates.length, 2)
  assert.equal(new Date(r.fields.due).getDate(), 10)
  const split = analyze('Submission due 12 March by 5 pm.')
  assert.equal(new Date(split.fields.due).getHours(), 17)
  assert.equal(analyze('Date: May 5, 2028\nBring a pen to the lab.').fields.due, '')
})
test('rescheduling reopens a completed deadline, sends only one reminder', () => {
  const now = Date.now(),
    n = { id: 'x', due: new Date(now + 6e4).toISOString() }
  const s = { x: { done: n.due, alerted: n.due } }
  assert.equal(upcoming([n], s, now).length, 0)
  assert.ok(!needsAlert(n, s.x, 60, now))
  n.due = new Date(now + 12e4).toISOString()
  assert.equal(upcoming([n], s, now).length, 1)
  assert.ok(needsAlert(n, s.x, 60, now))
  assert.ok(!needsAlert(n, { lead: -1 }, 60, now))
  assert.ok(!needsAlert(n, { alerted: n.due }, 60, now))
})
test('calendar export uses stable ID, sequence and alarm and escapes control text', () => {
  const s = openStore(':memory:'),
    n = s.list().find((n) => n.id === 'dbms')
  const content = calendar({ ...n, title: 'Hello, world\nEND:VEVENT' }, 60)
  assert.match(content, /UID:dbms@noticewise.local/)
  assert.match(content, /TRIGGER:-PT60M/)
  assert.match(content, /SEQUENCE:1/)
  assert.equal(content.split('\r\nEND:VEVENT').length, 2)
  s.close()
})
test('assistant scopes results to notices passed in', () => {
  const s = openStore(':memory:'),
    list = s.list().filter((n) => matches(n, profile))
  assert.equal(answer('DBMS', list, {}).items[0].id, 'dbms')
  assert.ok(answer('what changed?', list, {}).items.every((n) => n.version > 1))
  assert.equal(answer('circuit', list, {}).items.length, 0)
  s.close()
})
test('a trailing historical date cannot displace the new cutoff', () => {
  const result = analyze('Send portfolios until 28 May 2028, extended from 10 May 2028.')
  assert.equal(new Date(result.fields.due).getDate(), 28)
  assert.equal(result.dates.length, 2)
  assert.equal(analyze('The deadline was moved from 1 May 2028. Replacement pending.').fields.due, '')
})
