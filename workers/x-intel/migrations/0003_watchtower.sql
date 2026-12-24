-- Persistent Watchtower subscriptions and evidence-backed alerts.
CREATE TABLE IF NOT EXISTS watchtower_items (
 watch_id TEXT NOT NULL,
 mint TEXT NOT NULL,
 name TEXT,
 symbol TEXT,
 added_at INTEGER NOT NULL,
 last_checked_at INTEGER,
 last_risk REAL,
 last_liquidity REAL,
 last_price REAL,
 last_volume24 REAL,
 PRIMARY KEY (watch_id, mint)
);
CREATE INDEX IF NOT EXISTS idx_watchtower_scan_due ON watchtower_items(last_checked_at, mint);
CREATE INDEX IF NOT EXISTS idx_watchtower_mint ON watchtower_items(mint);
CREATE TABLE IF NOT EXISTS watchtower_alerts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 watch_id TEXT NOT NULL,
 mint TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 severity TEXT NOT NULL,
 title TEXT NOT NULL,
 detail TEXT NOT NULL,
 ai_summary TEXT,
 evidence_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_watchtower_alerts_user_time ON watchtower_alerts(watch_id, created_at DESC);
