-- Perfil no estilo Tinder
ALTER TABLE users ADD COLUMN IF NOT EXISTS prompts jsonb NOT NULL DEFAULT '[]';      -- [{q, a}] até 3
ALTER TABLE users ADD COLUMN IF NOT EXISTS lifestyle jsonb NOT NULL DEFAULT '{}';    -- {zodiac, education, ...}
ALTER TABLE users ADD COLUMN IF NOT EXISTS height_cm int CHECK (height_cm IS NULL OR height_cm BETWEEN 120 AND 230);
ALTER TABLE users ADD COLUMN IF NOT EXISTS anthem jsonb;                             -- {title, artist, spotifyId?, image?}

-- Planos: free | plus | gold | platinum
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','plus','gold','platinum'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_subscription_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS superlike_credits int NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS boost_credits int NOT NULL DEFAULT 0;
-- quem já era Premium vira Gold até o fim do período pago
UPDATE users SET plan = 'gold', plan_until = premium_until WHERE is_premium AND (premium_until IS NULL OR premium_until > now());

-- Passaporte e Incógnito
ALTER TABLE users ADD COLUMN IF NOT EXISTS passport_lat double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS passport_lng double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS passport_city text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS incognito boolean NOT NULL DEFAULT false;

-- Verificação por selfie
ALTER TABLE users ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS verifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pose        text NOT NULL,
  selfie_key  text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  similarity  real,
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS verifications_status_idx ON verifications(status, created_at);

-- Curtida prioritária e mensagem antes do match (Platinum)
ALTER TABLE swipes ADD COLUMN IF NOT EXISTS priority boolean NOT NULL DEFAULT false;
ALTER TABLE swipes ADD COLUMN IF NOT EXISTS note text CHECK (note IS NULL OR char_length(note) <= 140);

-- Destaques do dia (Top Picks)
CREATE TABLE IF NOT EXISTS top_picks (
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pick_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day      date NOT NULL,
  reason   text NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, pick_id, day)
);

-- Bloquear contatos da agenda (guardamos só o hash do número)
CREATE TABLE IF NOT EXISTS blocked_contacts (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone_hash text NOT NULL,
  PRIMARY KEY (user_id, phone_hash)
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_hash text;
UPDATE users SET phone_hash = encode(digest(phone, 'sha256'), 'hex') WHERE phone IS NOT NULL AND phone_hash IS NULL;
CREATE INDEX IF NOT EXISTS users_phone_hash_idx ON users(phone_hash);

-- Mensagens com GIF
ALTER TABLE messages ADD COLUMN IF NOT EXISTS gif_url text;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_body_check;
ALTER TABLE messages ADD CONSTRAINT messages_body_check CHECK (char_length(body) <= 2000 AND (char_length(body) >= 1 OR gif_url IS NOT NULL));

-- Histórico de Boosts (para a cota mensal do Gold/Platinum)
CREATE TABLE IF NOT EXISTS boosts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source     text NOT NULL CHECK (source IN ('plan','credit')),
  started_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS boosts_user_idx ON boosts(user_id, started_at);
