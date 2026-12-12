ALTER TABLE auth_google_states ADD COLUMN return_to TEXT;

CREATE TABLE payment_customers (
  account_id TEXT PRIMARY KEY REFERENCES auth_accounts(id),
  customer_id TEXT NOT NULL UNIQUE
);

CREATE TABLE payment_checkouts (
  session_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES auth_accounts(id),
  subscription_id TEXT NOT NULL
);
