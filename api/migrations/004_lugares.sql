-- Dados de referência (GeoNames), carregados por src/modules/lugares/importar.ts.
CREATE TABLE estados (
  pais    text NOT NULL,
  codigo  text NOT NULL,
  nome    text NOT NULL,
  PRIMARY KEY (pais, codigo)
);

CREATE TABLE cidades (
  id         integer PRIMARY KEY,
  pais       text NOT NULL,
  estado     text,
  nome       text NOT NULL,
  lat        double precision NOT NULL,
  lon        double precision NOT NULL,
  populacao  integer NOT NULL,
  ponto      point NOT NULL GENERATED ALWAYS AS (point(lon, lat)) STORED,
  FOREIGN KEY (pais, estado) REFERENCES estados (pais, codigo)
);
-- "Qual é a cidade mais próxima deste ponto?" sem olhar as 170 mil.
CREATE INDEX cidades_ponto ON cidades USING gist (ponto);
CREATE INDEX cidades_maiores ON cidades (pais, estado, populacao DESC);

-- Uma linha por nome: "Londres" e "London" levam à mesma cidade. O texto já vem
-- sem acentos e em minúsculas; text_pattern_ops faz o índice servir para LIKE 'lond%'.
CREATE TABLE nomes_de_cidade (
  cidade_id  integer NOT NULL REFERENCES cidades (id) ON DELETE CASCADE,
  pais       text NOT NULL,
  busca      text NOT NULL,
  PRIMARY KEY (cidade_id, busca)
);
CREATE INDEX nomes_de_cidade_busca ON nomes_de_cidade (pais, busca text_pattern_ops);

-- Qual versão de cada arquivo de dados já foi carregada.
CREATE TABLE dados_importados (
  nome    text PRIMARY KEY,
  versao  text NOT NULL
);
