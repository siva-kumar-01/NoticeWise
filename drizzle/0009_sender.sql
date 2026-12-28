CREATE TABLE email_sender_health (
  id INTEGER PRIMARY KEY CHECK (id=1),
  last_poll INTEGER NOT NULL
);
