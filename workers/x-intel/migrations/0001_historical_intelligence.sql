-- POKOBOT historical intelligence archive. Outcomes remain UNKNOWN unless independently established.
CREATE TABLE IF NOT EXISTS history_tokens (
 mint TEXT PRIMARY KEY,name TEXT,symbol TEXT,launchpad TEXT,narrative TEXT,creator_address TEXT,
 first_seen_at INTEGER NOT NULL,last_seen_at INTEGER NOT NULL,sample_count INTEGER NOT NULL DEFAULT 0,
 peak_fdv REAL,peak_liquidity REAL,latest_price REAL,latest_fdv REAL,latest_liquidity REAL,
 latest_volume1h REAL,latest_volume24 REAL,latest_price_change1h REAL,latest_buys1h INTEGER,latest_sells1h INTEGER,
 latest_metrics_json TEXT,outcome TEXT NOT NULL DEFAULT 'UNKNOWN',outcome_evidence_url TEXT,outcome_updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_history_tokens_narrative ON history_tokens(narrative,sample_count DESC);
CREATE INDEX IF NOT EXISTS idx_history_tokens_last_seen ON history_tokens(last_seen_at DESC);
CREATE TABLE IF NOT EXISTS history_snapshots (
 id INTEGER PRIMARY KEY AUTOINCREMENT,mint TEXT NOT NULL,bucket INTEGER NOT NULL,observed_at INTEGER NOT NULL,
 price REAL,fdv REAL,liquidity REAL,volume1h REAL,volume24 REAL,price_change1h REAL,buys1h INTEGER,sells1h INTEGER,
 age_seconds INTEGER,source_json TEXT,UNIQUE(mint,bucket)
);
CREATE INDEX IF NOT EXISTS idx_history_snapshots_mint_time ON history_snapshots(mint,observed_at DESC);
CREATE TABLE IF NOT EXISTS history_wallet_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,signature TEXT NOT NULL,mint TEXT NOT NULL,wallet TEXT NOT NULL,
 trade_type TEXT NOT NULL,observed_at INTEGER NOT NULL,token_amount REAL,sol_amount REAL,source TEXT,
 UNIQUE(signature,mint,wallet,trade_type)
);
CREATE INDEX IF NOT EXISTS idx_history_wallet_mint_time ON history_wallet_events(mint,observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_wallet_address ON history_wallet_events(wallet,observed_at DESC);
