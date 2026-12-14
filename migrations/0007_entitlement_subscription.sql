-- Keep existing allowances, but do not guess which subscription earned them.
ALTER TABLE payment_entitlements ADD COLUMN subscription_id TEXT;
