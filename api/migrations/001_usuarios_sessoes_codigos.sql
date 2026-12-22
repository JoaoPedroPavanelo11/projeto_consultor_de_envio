CREATE TABLE usuarios (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL,
  email       text,
  senha_hash  text,
  visitante   boolean NOT NULL DEFAULT false,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conta_tem_credenciais
    CHECK (visitante OR (email IS NOT NULL AND senha_hash IS NOT NULL))
);
CREATE UNIQUE INDEX usuarios_email_unico ON usuarios (lower(email));

-- Guardamos só o hash do token: quem ler o banco não consegue usar as sessões.
CREATE TABLE sessoes (
  token_hash  bytea PRIMARY KEY,
  usuario_id  uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  expira_em   timestamptz NOT NULL
);
CREATE INDEX sessoes_usuario ON sessoes (usuario_id);
CREATE INDEX sessoes_expiracao ON sessoes (expira_em);

-- A chave primária é o que garante que um código nunca se repete.
CREATE TABLE codigos (
  codigo      text PRIMARY KEY CHECK (codigo ~ '^[A-HJ-NP-Z2-9]{12}$'),
  usuario_id  uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX codigos_por_usuario ON codigos (usuario_id, criado_em DESC);
