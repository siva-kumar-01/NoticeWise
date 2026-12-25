import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
// Local tests use a SQLite adapter for the subset of D1 used by the Worker.
export function fixture(seed = true) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync('drizzle/0000_notices.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0001_universities.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0002_accounts.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0003_administration.sql', 'utf8'))
  if (seed)
    sqlite.exec(`
    INSERT INTO universities VALUES ('north','North University'), ('south','South University');
    INSERT INTO memberships (id,university_id,email,user_id,role,admin,department,year) VALUES
    ('m1','north','owner@example.test','local-test-owner','faculty',1,NULL,NULL),
    ('m2','north','student@example.test','local-student','student',0,'Computer Science','3'),
    ('m3','north','faculty@example.test','other-faculty','faculty',0,NULL,NULL),
    ('m4','south','dean@example.test','south-faculty','faculty',1,NULL,NULL),
    ('m5','south','lucy@example.test','south-student','student',0,'Computer Science','3');
  `)
  const DB = {
    async batch(queries) {
      sqlite.exec('BEGIN')
      try {
        const results = []
        for (const q of queries) results.push(await q.run())
        sqlite.exec('COMMIT')
        return results
      } catch (err) {
        sqlite.exec('ROLLBACK')
        throw err
      }
    },
    prepare(sql) {
      const statement = sqlite.prepare(sql)
      return {
        all: async () => ({ results: statement.all() }),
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
  const env = {
    DB,
    NOTICEWISE_OWNER_EMAIL: 'owner@example.test',
  }
  const headers = {
    'x-noticewise-membership': 'm1',
    'oai-authenticated-user-id': 'local-test-owner',
    'oai-authenticated-user-email': env.NOTICEWISE_OWNER_EMAIL,
    'oai-authenticated-user-full-name': 'Alex%20Rao',
    'oai-authenticated-user-full-name-encoding': 'percent-encoded-utf-8',
  }
  const student = {
    ...headers,
    'x-noticewise-membership': 'm2',
    'oai-authenticated-user-id': 'local-student',
    'oai-authenticated-user-email': 'student@example.test',
    'oai-authenticated-user-full-name': 'Sam%20Kumar',
  }
  return { env, headers, student, close: () => sqlite.close() }
}
