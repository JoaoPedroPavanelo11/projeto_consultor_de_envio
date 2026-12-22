-- O fuso de cada cidade (nome da IANA), para mostrar os eventos na hora de cada lugar.
-- O valor certo chega na próxima carga de lugares, que acontece logo depois da migração.
ALTER TABLE cidades ADD COLUMN fuso text NOT NULL DEFAULT 'UTC';
-- Visto de um avião, o que serve de referência são as cidades grandes.
CREATE INDEX cidades_grandes_ponto ON cidades USING gist (ponto) WHERE populacao >= 100000;
