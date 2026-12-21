-- Per-installation, seven-day online learning from completed paper trades only.
CREATE TABLE IF NOT EXISTS paper_learning_events (
 client_id TEXT NOT NULL,
 event_id TEXT NOT NULL,
 mint TEXT NOT NULL,
 opened_at INTEGER NOT NULL,
 closed_at INTEGER NOT NULL,
 return_pct REAL NOT NULL,
 hold_seconds REAL NOT NULL,
 exit_reason TEXT NOT NULL,
 features_json TEXT NOT NULL,
 strategy_version TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(client_id,event_id)
);
CREATE INDEX IF NOT EXISTS idx_paper_events_recent ON paper_learning_events(client_id,closed_at);
CREATE TABLE IF NOT EXISTS paper_model_state (
 client_id TEXT PRIMARY KEY,
 model_version TEXT NOT NULL,
 weights_json TEXT NOT NULL,
 bias REAL NOT NULL,
 sample_count INTEGER NOT NULL,
 mean_return_pct REAL,
 win_rate REAL,
 updated_at INTEGER NOT NULL
);
