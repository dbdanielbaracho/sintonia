-- Igual ao Tinder: sem senha. O e-mail é confirmado por código e serve para entrar em aparelho novo.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
-- E-mails vindos de Google/Apple/Facebook já são confirmados pelo provedor.
UPDATE users SET email_verified_at = now()
  WHERE email IS NOT NULL AND email_verified_at IS NULL AND (google_sub IS NOT NULL OR apple_sub IS NOT NULL OR facebook_sub IS NOT NULL);

CREATE TABLE IF NOT EXISTS email_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('login', 'verify')),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_codes_lookup ON email_codes(email, purpose, created_at DESC);
