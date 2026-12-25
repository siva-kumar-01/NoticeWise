CREATE TABLE super_admin (
  id INTEGER PRIMARY KEY CHECK(id=1),
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE super_sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  expires INTEGER NOT NULL,
  credential_salt TEXT NOT NULL
);
--> statement-breakpoint
ALTER TABLE memberships ADD COLUMN admin_revision TEXT NOT NULL DEFAULT '';
