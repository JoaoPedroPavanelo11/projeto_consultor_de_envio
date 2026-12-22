-- Links enviados por e-mail. A conta só passa a existir quando o link é usado,
-- então todo e-mail em "usuarios" já foi confirmado.
CREATE TABLE tokens_email (
  token_hash  bytea PRIMARY KEY,
  tipo        text NOT NULL CHECK (tipo IN ('cadastro', 'senha')),
  email       text NOT NULL,
  expira_em   timestamptz NOT NULL
);
CREATE INDEX tokens_email_email ON tokens_email (email);

-- Limites que precisam valer em todas as cópias do app (ex.: e-mails por dia).
CREATE TABLE cotas (
  chave        text PRIMARY KEY,
  usados       integer NOT NULL,
  reinicia_em  timestamptz NOT NULL
);

-- O segredo é cifrado pelo app: quem ler só o banco não consegue gerar códigos.
ALTER TABLE usuarios
  ADD COLUMN totp_segredo bytea,
  ADD COLUMN totp_ativo boolean NOT NULL DEFAULT false,
  ADD COLUMN totp_ultimo_passo bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT totp_ativo_tem_segredo CHECK (NOT totp_ativo OR totp_segredo IS NOT NULL);

CREATE TABLE codigos_reserva (
  usuario_id  uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  hash        bytea NOT NULL,
  PRIMARY KEY (usuario_id, hash)
);
