-- Index rolling-window specialist reads without changing stored observations.
CREATE INDEX IF NOT EXISTS idx_history_snapshots_observed_at ON history_snapshots(observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_wallet_observed_at ON history_wallet_events(observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_tokens_first_seen ON history_tokens(first_seen_at DESC);
