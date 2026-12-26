-- Keep all existing campus_profiles and university IDs intact. New campuses
-- are identified by AISHE code even when their official email host is shared.
CREATE TABLE campus_registrations (
  code TEXT PRIMARY KEY NOT NULL,
  university_id TEXT NOT NULL UNIQUE REFERENCES universities(id),
  domain TEXT COLLATE NOCASE NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0 CHECK (shared IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX exclusive_campus_domain ON campus_registrations(domain) WHERE shared=0;
