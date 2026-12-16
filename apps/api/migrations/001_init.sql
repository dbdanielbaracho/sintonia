CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL UNIQUE,
  password_hash    text NOT NULL,
  name             text NOT NULL,
  birthdate        date NOT NULL,
  gender           text NOT NULL CHECK (gender IN ('man','woman','nonbinary')),
  show_me          text[] NOT NULL DEFAULT ARRAY['man','woman','nonbinary'],
  bio              text NOT NULL DEFAULT '',
  job              text NOT NULL DEFAULT '',
  school           text NOT NULL DEFAULT '',
  city             text NOT NULL DEFAULT '',
  interests        text[] NOT NULL DEFAULT '{}',
  lat              double precision,
  lng              double precision,
  min_age          int NOT NULL DEFAULT 18 CHECK (min_age >= 18),
  max_age          int NOT NULL DEFAULT 99,
  max_distance_km  int NOT NULL DEFAULT 50,
  discoverable     boolean NOT NULL DEFAULT true,
  onboarded        boolean NOT NULL DEFAULT false,
  is_premium       boolean NOT NULL DEFAULT false,
  premium_until    timestamptz,
  boost_until      timestamptz,
  is_admin         boolean NOT NULL DEFAULT false,
  banned           boolean NOT NULL DEFAULT false,
  push_token       text,
  last_active_at   timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url         text NOT NULL,
  storage_key text,
  position    int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS photos_user_idx ON photos(user_id, position);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS swipes (
  swiper_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  swiped_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action     text NOT NULL CHECK (action IN ('like','pass','superlike')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (swiper_id, swiped_id)
);
CREATE INDEX IF NOT EXISTS swipes_swiped_idx ON swipes(swiped_id, action);
CREATE INDEX IF NOT EXISTS swipes_recent_idx ON swipes(swiper_id, created_at);

CREATE TABLE IF NOT EXISTS matches (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz,
  unmatched_at    timestamptz,
  unmatched_by    uuid,
  CHECK (user_a < user_b),
  UNIQUE (user_a, user_b)
);
CREATE INDEX IF NOT EXISTS matches_b_idx ON matches(user_b);

CREATE TABLE IF NOT EXISTS messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id   uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sender_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
CREATE INDEX IF NOT EXISTS messages_match_idx ON messages(match_id, created_at);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      text NOT NULL,
  details     text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','actioned')),
  resolved_by uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);
