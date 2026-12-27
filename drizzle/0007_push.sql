CREATE TABLE push_subscriptions (
  session_digest TEXT PRIMARY KEY NOT NULL REFERENCES login_sessions(digest) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL
);
