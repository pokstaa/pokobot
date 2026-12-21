-- Server-side best-effort Solana pool discovery heartbeat and coverage history.
CREATE TABLE IF NOT EXISTS server_discovery_runs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 started_at INTEGER NOT NULL,
 completed_at INTEGER NOT NULL,
 status TEXT NOT NULL,
 pools_seen INTEGER NOT NULL DEFAULT 0,
 unique_tokens INTEGER NOT NULL DEFAULT 0,
 snapshots_written INTEGER NOT NULL DEFAULT 0,
 source TEXT NOT NULL,
 error TEXT
);
CREATE INDEX IF NOT EXISTS idx_server_discovery_runs_completed
 ON server_discovery_runs(completed_at DESC);
