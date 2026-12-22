-- Persist PumpPortal-observed creator addresses so token dossiers can inspect prior launches.
ALTER TABLE history_tokens ADD COLUMN creator_address TEXT;
CREATE INDEX IF NOT EXISTS idx_history_tokens_creator_seen ON history_tokens(creator_address,first_seen_at DESC);
