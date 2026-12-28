CREATE TABLE email_reminders (
  membership TEXT PRIMARY KEY NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  address TEXT NOT NULL,
  confirm_digest TEXT UNIQUE,
  confirm_until INTEGER NOT NULL,
  stop_key TEXT NOT NULL UNIQUE,
  checked_day INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE reminder_progress (
  membership TEXT NOT NULL REFERENCES email_reminders(membership) ON DELETE CASCADE,
  notice_id TEXT NOT NULL,
  read_version INTEGER NOT NULL DEFAULT 0,
  done_due TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (membership,notice_id)
);
