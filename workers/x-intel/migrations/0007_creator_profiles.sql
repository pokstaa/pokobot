-- Persist creator addresses observed directly in PumpPortal launch events.
-- Addresses are identifiers, not verified real-world identities.
ALTER TABLE history_tokens ADD COLUMN creator_address TEXT;
CREATE INDEX IF NOT EXISTS idx_history_tokens_creator_last_seen
 ON history_tokens(creator_address,last_seen_at DESC);
