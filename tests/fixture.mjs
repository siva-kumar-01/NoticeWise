import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
// Local tests use a SQLite adapter for the subset of D1 used by the Worker.
export function fixture() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync('drizzle/0000_notices.sql', 'utf8'))
  const DB = {
    prepare(sql) {
      const statement = sqlite.prepare(sql)
      return {
        bind(...args) {
          return {
            all: async () => ({ results: statement.all(...args) }),
            first: async () => statement.get(...args),
            run: async () => ({ meta: statement.run(...args) }),
          }
        },
      }
    },
  }
  const env = { DB, NOTICEWISE_OWNER_EMAIL: 'owner@example.test' }
  const headers = {
    'oai-authenticated-user-id': 'local-test-owner',
    'oai-authenticated-user-email': env.NOTICEWISE_OWNER_EMAIL,
    'oai-authenticated-user-full-name': 'Alex%20Rao',
    'oai-authenticated-user-full-name-encoding': 'percent-encoded-utf-8',
  }
  return { env, headers, close: () => sqlite.close() }
}
