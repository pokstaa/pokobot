-- Persist creator addresses observed from PumpPortal launch events.
-- Addresses are on-chain identifiers, not verified real-world identities.
ALTER TABLE history_tokens ADD COLUMN creator_address TEXT;
CREATE INDEX IF NOT EXISTS idx_history_tokens_creator_last_seen
 ON history_tokens(creator_address,last_seen_at DESC);
