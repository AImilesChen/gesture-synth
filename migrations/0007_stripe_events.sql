CREATE TABLE stripe_events (id TEXT PRIMARY KEY);
CREATE TABLE stripe_refunded_invoices (id TEXT PRIMARY KEY);
ALTER TABLE payment_entitlements ADD COLUMN subscription_id TEXT;
