-- Cadastro pelo e-mail: o código pode ser pedido antes de a conta existir (a conta nasce ao confirmar o código).
ALTER TABLE email_codes ALTER COLUMN user_id DROP NOT NULL;
