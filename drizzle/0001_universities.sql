CREATE TABLE universities (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE
);
--> statement-breakpoint
CREATE TABLE memberships (
  id TEXT PRIMARY KEY NOT NULL,
  university_id TEXT NOT NULL REFERENCES universities(id),
  email TEXT COLLATE NOCASE NOT NULL UNIQUE,
  user_id TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('faculty','student')),
  admin INTEGER NOT NULL DEFAULT 0 CHECK (admin IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  department TEXT,
  year TEXT,
  CHECK ((role='faculty' AND department IS NULL AND year IS NULL)
      OR (role='student' AND admin=0 AND department IS NOT NULL AND year IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX members_by_university ON memberships(university_id, email);
--> statement-breakpoint
ALTER TABLE notice_versions ADD COLUMN university_id TEXT REFERENCES universities(id);
--> statement-breakpoint
CREATE INDEX notices_by_university ON notice_versions(university_id, notice_id, version DESC);
