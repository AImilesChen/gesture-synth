-- Only verified payment synchronization may populate this table.
CREATE TABLE payment_entitlements (
  account_id TEXT PRIMARY KEY REFERENCES auth_accounts(id),
  plan TEXT NOT NULL CHECK(plan IN ('pro', 'pro-annual', 'free')),
  paid_through INTEGER NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_period_end IN (0, 1)),
  provider_version INTEGER NOT NULL
);
CREATE INDEX export_batches_expiry ON export_batches(created_at);
