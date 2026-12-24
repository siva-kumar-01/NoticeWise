import test from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../server/http.mjs'
import { openStore } from '../server/store.mjs'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const draft = {
  title: 'History colloquium',
  category: 'Events',
  summary: 'Meet in Hall A.',
  body: 'Bring your student ID.',
  department: 'All',
  year: 'All',
  source: 'History Club',
  important: false,
  due: '',
}
test('a second client reads an acknowledged notice, edits conflict and invalid inputs fail', async (t) => {
  const store = openStore(':memory:')
  const server = app(store).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    store.close()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/notices'
  const publish = (data, from = origin) =>
    fetch(url, {
      method: 'POST',
      headers: { Origin: from, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  assert.equal((await publish(draft, 'https://unrelated.invalid')).status, 403)
  assert.equal((await publish({ ...draft, summary: ' ' })).status, 400)
  assert.equal((await publish({ ...draft, department: 'All course groups' })).status, 400)
  assert.equal((await publish({ ...draft, due: 'tomorrow' })).status, 400)
  assert.equal((await publish({ ...draft, body: 'x'.repeat(100001) })).status, 413)
  const result = await publish(draft)
  assert.equal(result.status, 201)
  const saved = await result.json()
  const list = await (await fetch(url)).json()
  assert.equal(list[0].title, 'History colloquium')
  assert.equal((await publish({ ...saved, body: 'Updated.' })).status, 201)
  assert.equal((await publish({ ...saved, body: 'Older version.' })).status, 409)
  assert.equal((await (await fetch(url)).json())[0].history[0].body, draft.body)
})
test('a clean restart reads the same SQLite history', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'noticewise-testing-'))
  const file = join(folder, 'notices.sqlite')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const first = openStore(file)
  const n = first.publish(draft)
  first.publish({ ...n, title: 'New title' })
  first.close()
  const second = openStore(file)
  assert.equal(second.list().find((item) => item.id === n.id).history[0].title, n.title)
  second.close()
})
