CREATE TABLE campus_profiles (
  code TEXT PRIMARY KEY NOT NULL,
  university_id TEXT NOT NULL UNIQUE REFERENCES universities(id),
  domain TEXT COLLATE NOCASE NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  login TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  code TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('student','faculty')),
  department TEXT,
  year TEXT,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created INTEGER NOT NULL,
  activation_hash TEXT,
  activation_expires INTEGER,
  membership TEXT UNIQUE REFERENCES memberships(id),
  CHECK((role='faculty' AND department IS NULL AND year IS NULL) OR
        (role='student' AND department IS NOT NULL AND year IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX pending_campus ON accounts(code, membership, created);
--> statement-breakpoint
CREATE TABLE login_sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX expiring_sessions ON login_sessions(expires);
--> statement-breakpoint
CREATE TABLE auth_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX expiring_limits ON auth_limits(expires);
