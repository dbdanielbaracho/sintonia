-- Recursos novos no modelo do Tinder: Instagram no perfil, aviso "Tem certeza?", Super Boost,
-- Modos (Música, Astrologia, Universitário) e Double Date.

-- Perfil
ALTER TABLE users ADD COLUMN IF NOT EXISTS instagram text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS songs jsonb NOT NULL DEFAULT '[]'::jsonb;      -- Modo Música: até 20 músicas
ALTER TABLE users ADD COLUMN IF NOT EXISTS astro_on boolean NOT NULL DEFAULT false;        -- participa do Modo Astrologia
ALTER TABLE users ADD COLUMN IF NOT EXISTS college_email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS college_domain text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS college_name text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS college_verified_at timestamptz;
CREATE INDEX IF NOT EXISTS users_college_domain ON users(college_domain) WHERE college_verified_at IS NOT NULL;

-- Super Boost
ALTER TABLE users ADD COLUMN IF NOT EXISTS superboost_credits int NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS superboost_until timestamptz;

-- "Tem certeza?" / "Isso te incomodou?"
ALTER TABLE messages ADD COLUMN IF NOT EXISTS flagged boolean NOT NULL DEFAULT false;

-- Código de e-mail também para confirmar o e-mail da faculdade
ALTER TABLE email_codes DROP CONSTRAINT IF EXISTS email_codes_purpose_check;
ALTER TABLE email_codes ADD CONSTRAINT email_codes_purpose_check CHECK (purpose IN ('login', 'verify', 'college'));

-- ---------- Double Date ----------
-- Dupla: quem convida (owner) + amigo. O convite é um link com código; vira dupla quando o amigo aceita.
CREATE TABLE IF NOT EXISTS dd_pairs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id uuid REFERENCES users(id) ON DELETE CASCADE,
  invite_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'ended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  ended_at timestamptz,
  CHECK (friend_id IS NULL OR friend_id <> owner_id)
);
CREATE INDEX IF NOT EXISTS dd_pairs_owner ON dd_pairs(owner_id) WHERE status <> 'ended';
CREATE INDEX IF NOT EXISTS dd_pairs_friend ON dd_pairs(friend_id) WHERE status <> 'ended';
CREATE UNIQUE INDEX IF NOT EXISTS dd_pairs_unique_active
  ON dd_pairs (LEAST(owner_id, friend_id), GREATEST(owner_id, friend_id)) WHERE status = 'active';

-- Curtida de dupla para dupla. Basta uma pessoa de cada dupla curtir a outra dupla para dar match.
CREATE TABLE IF NOT EXISTS dd_swipes (
  swiper_pair uuid NOT NULL REFERENCES dd_pairs(id) ON DELETE CASCADE,
  swiped_pair uuid NOT NULL REFERENCES dd_pairs(id) ON DELETE CASCADE,
  swiper_user uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('like', 'pass')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (swiper_pair, swiped_pair, swiper_user)
);
CREATE INDEX IF NOT EXISTS dd_swipes_swiped ON dd_swipes(swiped_pair);

-- Match entre duas duplas = conversa em grupo com as 4 pessoas.
CREATE TABLE IF NOT EXISTS dd_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pair_a uuid NOT NULL REFERENCES dd_pairs(id) ON DELETE CASCADE,
  pair_b uuid NOT NULL REFERENCES dd_pairs(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz,
  ended_at timestamptz,
  CHECK (pair_a < pair_b),
  UNIQUE (pair_a, pair_b)
);

CREATE TABLE IF NOT EXISTS dd_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES dd_matches(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '',
  gif_url text,
  flagged boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dd_messages_match ON dd_messages(match_id, created_at);

-- Leitura do chat em grupo: até onde cada pessoa leu.
CREATE TABLE IF NOT EXISTS dd_reads (
  match_id uuid NOT NULL REFERENCES dd_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, user_id)
);

-- Histórico de Boosts também registra o Super Boost
ALTER TABLE boosts DROP CONSTRAINT IF EXISTS boosts_source_check;
ALTER TABLE boosts ADD CONSTRAINT boosts_source_check CHECK (source IN ('plan', 'credit', 'superboost'));
