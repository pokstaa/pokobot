-- Persist provider circuit-breaker state across Worker isolates and restarts.
CREATE TABLE IF NOT EXISTS provider_circuit_breakers (
  host TEXT PRIMARY KEY,
  cooldown_until INTEGER NOT NULL,
  failure_count INTEGER NOT NULL DEFAULT 1,
  last_status INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_circuit_breakers_cooldown
  ON provider_circuit_breakers(cooldown_until);
