-- ============================================================================
-- MIGRASI 002: AUTENTIKASI & RBAC SEDERHANA (ADMIN vs OPERATOR_GUDANG)
-- ============================================================================
-- Menggunakan PostgreSQL 19 native uuidv7(). Password disimpan dalam format
-- scrypt:<salt_hex>:<hash_hex> dari Node.js crypto.scryptSync (tidak pernah plaintext).

CREATE TABLE IF NOT EXISTS app_users (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    username VARCHAR(60) NOT NULL UNIQUE,
    display_name VARCHAR(120) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR_GUDANG')),
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_app_users_updated_at'
    ) THEN
        CREATE TRIGGER trg_app_users_updated_at
        BEFORE UPDATE ON app_users
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_app_users_username ON app_users(username);
