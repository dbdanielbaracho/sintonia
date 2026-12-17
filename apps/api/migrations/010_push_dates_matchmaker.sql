-- Notificações push (app Android/iPhone via Expo e site via Web Push), Share My Date e Matchmaker — como no Tinder.

-- Cada aparelho/navegador da pessoa recebe notificação: uma linha por aparelho.
CREATE TABLE IF NOT EXISTS push_devices (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('expo', 'web')),
  token        text NOT NULL UNIQUE,          -- token do Expo ou endpoint do navegador
  keys         jsonb,                         -- Web Push: { p256dh, auth }
  platform     text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_devices_user_idx ON push_devices(user_id);
INSERT INTO push_devices(user_id, kind, token)
  SELECT id, 'expo', push_token FROM users WHERE push_token LIKE 'ExponentPushToken%'
  ON CONFLICT (token) DO NOTHING;

-- Quais notificações a pessoa quer receber (vazio = todas ligadas).
ALTER TABLE users ADD COLUMN IF NOT EXISTS notif_prefs jsonb NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_like_push_at timestamptz;

-- Chaves geradas pelo próprio servidor (ex.: VAPID do Web Push), quando não vêm de variável de ambiente.
CREATE TABLE IF NOT EXISTS app_secrets (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Share My Date: plano do encontro com um match, compartilhado por link com amigos e família.
CREATE TABLE IF NOT EXISTS date_plans (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id    uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  other_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       text NOT NULL UNIQUE,
  starts_at   timestamptz NOT NULL,
  place       text NOT NULL,
  address     text,
  note        text,
  canceled_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS date_plans_user_idx ON date_plans(user_id, starts_at);

-- Matchmaker: amigos (mesmo sem conta) recebem um link por 24 h e recomendam perfis.
CREATE TABLE IF NOT EXISTS mm_sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code       text NOT NULL UNIQUE,
  focus_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  ended_at   timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mm_sessions_user_idx ON mm_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mm_matchmakers (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   uuid NOT NULL REFERENCES mm_sessions(id) ON DELETE CASCADE,
  name         text NOT NULL,
  token_hash   text NOT NULL UNIQUE,
  user_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  last_push_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mm_matchmakers_session_idx ON mm_matchmakers(session_id);

CREATE TABLE IF NOT EXISTS mm_votes (
  matchmaker_id uuid NOT NULL REFERENCES mm_matchmakers(id) ON DELETE CASCADE,
  profile_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action        text NOT NULL CHECK (action IN ('like', 'pass')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (matchmaker_id, profile_id)
);
CREATE INDEX IF NOT EXISTS mm_votes_profile_idx ON mm_votes(profile_id) WHERE action = 'like';
