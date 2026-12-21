-- Server-owned autonomous paper portfolio state; real wallets and orders are never stored.
CREATE TABLE IF NOT EXISTS paper_portfolios (
 client_id TEXT PRIMARY KEY,
 active INTEGER NOT NULL DEFAULT 0,
 entries_enabled INTEGER NOT NULL DEFAULT 0,
 cash REAL NOT NULL DEFAULT 10,
 realized REAL NOT NULL DEFAULT 0,
 positions_json TEXT NOT NULL DEFAULT '[]',
 trades_json TEXT NOT NULL DEFAULT '[]',
 cooldowns_json TEXT NOT NULL DEFAULT '{}',
 day_key TEXT NOT NULL,
 day_start_equity REAL NOT NULL DEFAULT 10,
 peak_equity REAL NOT NULL DEFAULT 10,
 last_scan_at INTEGER,
 last_decision TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_portfolios_active ON paper_portfolios(active);
