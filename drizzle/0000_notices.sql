CREATE TABLE notice_versions (
  owner_id TEXT NOT NULL,
  notice_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  content TEXT NOT NULL,
  PRIMARY KEY (owner_id, notice_id, version)
);
