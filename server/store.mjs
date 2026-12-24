import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { seed } from './seed.mjs'
import { changed } from '../src/domain.mjs'
import { validate, invalid } from './validation.mjs'

export function openStore(file) {
  const db = new DatabaseSync(file)
  db.exec(
    'CREATE TABLE IF NOT EXISTS notices (id TEXT, version INTEGER, content TEXT NOT NULL, PRIMARY KEY(id, version))',
  )
  function transaction(run) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const add = db.prepare('INSERT INTO notices VALUES (?,?,?)')
  const insert = (n) => add.run(n.id, n.version, JSON.stringify(n))
  transaction(() => {
    if (!db.prepare('SELECT 1 FROM notices LIMIT 1').get()) seed().forEach(insert)
  })
  function list() {
    const items = new Map()
    for (const row of db.prepare('SELECT * FROM notices ORDER BY version ASC').all()) {
      const n = JSON.parse(row.content),
        prev = items.get(n.id)
      if (!prev) {
        items.set(n.id, { ...n, history: [] })
        continue
      }
      const { history, ...last } = prev
      items.set(n.id, { ...n, history: [last, ...history] })
    }
    return [...items.values()].sort((a, b) => b.created.localeCompare(a.created))
  }
  function publish(input) {
    const fields = validate(input)
    return transaction(() => {
      const id = input.id || randomUUID()
      if (typeof id !== 'string') invalid('Invalid ID.')
      const row = db
        .prepare('SELECT content FROM notices WHERE id=? ORDER BY version DESC LIMIT 1')
        .get(id)
      const prev = row ? JSON.parse(row.content) : null
      if (input.id && !prev) invalid('Notice not found.', 404)
      if (prev && input.version !== prev.version)
        invalid('A newer revision exists. Reopen the notice to review it before editing.', 409)
      const current = {
        ...fields,
        id,
        version: (prev?.version || 0) + 1,
        created: new Date().toISOString(),
        attachment: prev?.attachment || '',
      }
      if (prev && !changed(prev, current).length) invalid('Make a change before publishing a revision.')
      insert(current)
      return current
    })
  }
  return { list, publish, close: () => db.close() }
}
