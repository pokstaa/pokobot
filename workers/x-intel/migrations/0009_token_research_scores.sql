-- Scheduled evidence-based research classifications for the discovery board.
CREATE TABLE IF NOT EXISTS token_research_scores (
 mint TEXT PRIMARY KEY,
 category TEXT NOT NULL,
 score INTEGER NOT NULL,
 confidence TEXT NOT NULL,
 evidence_json TEXT NOT NULL,
 sample_count INTEGER NOT NULL DEFAULT 0,
 researched_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_token_research_category
 ON token_research_scores(category,score DESC,researched_at DESC);
CREATE INDEX IF NOT EXISTS idx_token_research_expiry
 ON token_research_scores(expires_at);
