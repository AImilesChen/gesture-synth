CREATE TABLE shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  submission_key TEXT NOT NULL UNIQUE,
  source_bucket TEXT NOT NULL
);
CREATE INDEX contact_source_time ON shipsite_contact_messages(source_bucket, created_at);
