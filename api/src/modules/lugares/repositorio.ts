import type { Executor } from '../../shared/banco.js';

export type Estado = { codigo: string; nome: string };
export type Cidade = { id: number; nome: string; estado: string | null; pais: string; lat: number; lon: number };

const CIDADE = 'c.id, c.nome, e.nome AS estado, c.pais, c.lat, c.lon';
const COM_ESTADO = 'LEFT JOIN estados e ON e.pais = c.pais AND e.codigo = c.estado';

/** Pula de um país para o próximo no índice, em vez de ler todas as cidades. */
export async function listarPaises(db: Executor): Promise<string[]> {
  const { rows } = await db.query<{ pais: string }>(
    `WITH RECURSIVE p AS (
       (SELECT pais FROM cidades ORDER BY pais LIMIT 1)
       UNION ALL
       SELECT (SELECT c.pais FROM cidades c WHERE c.pais > p.pais ORDER BY c.pais LIMIT 1) FROM p WHERE p.pais IS NOT NULL
     ) SELECT pais FROM p WHERE pais IS NOT NULL`,
  );
  return rows.map((r) => r.pais);
}

export async function listarEstados(db: Executor, pais: string): Promise<Estado[]> {
  const { rows } = await db.query<Estado>('SELECT codigo, nome FROM estados WHERE pais = $1', [pais]);
  return rows.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** `inicio` precisa vir de normalizar(): sem % nem _, que teriam significado no LIKE. */
export async function buscarCidades(db: Executor, pais: string, estado: string | null, inicio: string, limite: number): Promise<Cidade[]> {
  const valores: unknown[] = [pais, limite];
  // Cada filtro só entra no SQL quando é usado, para o Postgres escolher o índice certo.
  const noEstado = estado ? `AND c.estado = $${valores.push(estado)}` : '';
  const comNome = inicio ? `AND c.id IN (SELECT cidade_id FROM nomes_de_cidade WHERE pais = $1 AND busca LIKE $${valores.push(`${inicio}%`)})` : '';
  const { rows } = await db.query<Cidade>(
    // Escolhe as cidades primeiro e só depois junta o nome do estado: metade do tempo.
    `SELECT ${CIDADE}
     FROM (SELECT * FROM cidades c WHERE c.pais = $1 ${noEstado} ${comNome} ORDER BY c.populacao DESC, c.id LIMIT $2) c ${COM_ESTADO}
     ORDER BY c.populacao DESC, c.id`,
    valores,
  );
  return rows;
}

export async function cidadePorId(db: Executor, id: number): Promise<Cidade | null> {
  const { rows } = await db.query<Cidade>(`SELECT ${CIDADE} FROM cidades c ${COM_ESTADO} WHERE c.id = $1`, [id]);
  return rows[0] ?? null;
}

/** As cidades mais conhecidas de uma região, e as vizinhas mais próximas, para dar referência no mapa. */
export async function maioresPerto(db: Executor, lat: number, lon: number, limite: number): Promise<Pick<Cidade, 'nome' | 'lat' | 'lon'>[]> {
  const { rows } = await db.query(
    `WITH perto AS (
       SELECT id, nome, lat, lon, populacao, row_number() OVER () AS vizinha
       FROM (SELECT * FROM cidades ORDER BY ponto <-> point($1, $2) LIMIT 300) mais_proximas
     ), ordenadas AS (SELECT *, row_number() OVER (ORDER BY populacao DESC, id) AS tamanho FROM perto)
     SELECT nome, lat, lon FROM ordenadas WHERE tamanho <= $3 OR vizinha <= $3 ORDER BY tamanho`,
    [lon, lat, limite],
  );
  return rows;
}

/** Candidatas por distância em graus, que o índice sabe ordenar; quem chama refaz a conta em km. */
export async function cidadesVizinhas(db: Executor, lat: number, lon: number, limite: number): Promise<(Cidade & { populacao: number })[]> {
  const { rows } = await db.query<Cidade & { populacao: number }>(
    `SELECT ${CIDADE}, c.populacao FROM (SELECT * FROM cidades ORDER BY ponto <-> point($1, $2) LIMIT $3) c ${COM_ESTADO}`,
    [lon, lat, limite],
  );
  return rows;
}
