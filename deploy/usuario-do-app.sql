-- Rode uma vez no banco de produção, com a conta dona, DEPOIS da primeira migração:
--   psql "<url da conta dona>" -v senha="<senha nova>" -f deploy/usuario-do-app.sql
-- O app usa este usuário: lê e grava linhas, mas não cria, altera nem apaga tabelas.
CREATE ROLE rastreio_app LOGIN PASSWORD :'senha';
GRANT USAGE ON SCHEMA public TO rastreio_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rastreio_app;
REVOKE INSERT, UPDATE, DELETE ON migracoes, dados_importados, estados, cidades, nomes_de_cidade FROM rastreio_app;
-- Tabelas criadas por migrações futuras já nascem com as mesmas permissões.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO rastreio_app;
