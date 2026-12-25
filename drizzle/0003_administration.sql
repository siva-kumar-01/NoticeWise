ALTER TABLE memberships ADD COLUMN first_name TEXT;
--> statement-breakpoint
ALTER TABLE memberships ADD COLUMN last_name TEXT;
--> statement-breakpoint
CREATE INDEX university_notice_author ON notice_versions(university_id,owner_id,notice_id,version);
--> statement-breakpoint
CREATE INDEX sessions_by_account ON login_sessions(account_id);
--> statement-breakpoint
CREATE UNIQUE INDEX one_admin_per_campus ON memberships(university_id) WHERE admin=1;
