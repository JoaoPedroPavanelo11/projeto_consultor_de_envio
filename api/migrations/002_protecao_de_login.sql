-- Contas saem sozinhas depois de um tempo sem uso. Nulo = sem esse limite
-- (visitantes, que só têm a sessão para voltar aos seus códigos).
ALTER TABLE sessoes ADD COLUMN inativa_em timestamptz;
UPDATE sessoes s SET inativa_em = now() + interval '24 hours'
  FROM usuarios u WHERE u.id = s.usuario_id AND NOT u.visitante;

-- Fica no banco para valer em todas as cópias do app. A chave é o hash do
-- e-mail tentado, exista a conta ou não, para o bloqueio não revelar contas.
CREATE TABLE tentativas_login (
  chave        bytea PRIMARY KEY,
  falhas       integer NOT NULL,
  ultima_em    timestamptz NOT NULL,
  liberado_em  timestamptz NOT NULL
);
CREATE INDEX tentativas_login_ultima ON tentativas_login (ultima_em);
