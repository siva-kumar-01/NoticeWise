import { createHash } from 'node:crypto'
export const temporary = 'synthetic test passphrase'
const hash = (s) => createHash('sha256').update(s).digest('hex')
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
// Local tests use a SQLite adapter for the subset of D1 used by the Worker.
export function fixture(seed = true) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync('drizzle/0000_notices.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0001_universities.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0002_accounts.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0003_administration.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0004_super_admin.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0005_private_login.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0006_campus_registrations.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0007_push.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0008_email_reminders.sql', 'utf8'))
  sqlite.exec(readFileSync('drizzle/0009_sender.sql', 'utf8'))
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
  if (seed) {
    sqlite.exec(`
    INSERT INTO campus_profiles VALUES ('U-0456','north','iitm.ac.in'),('U-test','south','example.test');
    INSERT INTO accounts(id,login,email,first_name,last_name,code,role,salt,password_hash,created,membership)
    VALUES ('test1','north.head','owner@example.test','Alex','Rao','U-0456','faculty','0000','0000',1,'m1'),
    ('test4','south.head','dean@example.test','Jamie','Dean','U-test','faculty','0000','0000',1,'m4');
    `)
    if (seed !== 'browser')
      sqlite.exec(`
      INSERT INTO accounts(id,login,email,first_name,last_name,code,role,department,year,salt,password_hash,created,membership)
      SELECT 'test'||substr(m.id,2),'test.'||m.id,m.email,'Test','Member',c.code,m.role,m.department,m.year,'0000','0000',1,m.id FROM memberships m JOIN campus_profiles c ON c.university_id=m.university_id WHERE m.admin=0;
    `)
    for (const id of seed === 'browser' ? ['1', '4'] : ['1', '2', '3', '4', '5'])
      sqlite
        .prepare('INSERT INTO login_sessions VALUES(?,?,?)')
        .run(hash(id.repeat(64)), 'test' + id, Date.now() + 600000)
    if (seed === 'browser')
      sqlite.exec(
        "DELETE FROM memberships WHERE id IN ('m2','m3','m5');UPDATE universities SET name='IIT Madras' WHERE id='north';",
      )
  }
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
        first: async () => statement.get(),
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
    NOTICEWISE_SUPER_ADMIN_BOOTSTRAP: hash(temporary),
    NOTICEWISE_OWNER_EMAIL: 'owner@example.test',
  }
  const headers = {
    'x-noticewise-membership': 'm1',
    'x-noticewise-session': '1'.repeat(64),
  }
  const student = {
    'x-noticewise-membership': 'm2',
    'x-noticewise-session': '2'.repeat(64),
  }
  return { env, headers, student, close: () => sqlite.close() }
}
