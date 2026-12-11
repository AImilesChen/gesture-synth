CREATE TABLE auth_accounts (
  id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
);
CREATE INDEX auth_session_account ON auth_sessions(account_id);
CREATE INDEX auth_session_expiry ON auth_sessions(expires_at);
CREATE TABLE auth_google_states (
  state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, pkce_verifier TEXT NOT NULL,
  nonce TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX auth_google_expiry ON auth_google_states(expires_at);
CREATE TABLE site_rate_limits (
  scope TEXT NOT NULL, subject TEXT NOT NULL, window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  PRIMARY KEY(scope,subject,window_start)
);
CREATE INDEX site_rate_expiry ON site_rate_limits(expires_at);
