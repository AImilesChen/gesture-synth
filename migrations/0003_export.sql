CREATE TABLE export_batches (
  account_id TEXT NOT NULL REFERENCES auth_accounts(id),
  idempotency_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  quota_month TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, idempotency_key)
);
CREATE INDEX export_batches_month ON export_batches(account_id, quota_month);
