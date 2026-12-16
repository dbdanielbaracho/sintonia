-- Cadastro no estilo Tinder: a conta nasce só com o método de login (celular, Google, Apple, Facebook ou e-mail)
-- e o perfil é preenchido no passo a passo seguinte.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN name DROP NOT NULL;
ALTER TABLE users ALTER COLUMN birthdate DROP NOT NULL;
ALTER TABLE users ALTER COLUMN gender DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS relationship_goal text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS show_me_set boolean NOT NULL DEFAULT true;
ALTER TABLE users ALTER COLUMN show_me_set SET DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason text;
