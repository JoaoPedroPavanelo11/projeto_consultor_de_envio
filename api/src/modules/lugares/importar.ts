import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { emTransacao, type Banco, type Executor } from '../../shared/banco.js';

const ARQUIVO = new URL('../../../dados/lugares.tsv.gz', import.meta.url);
const TRAVA = 727_002;
const LOTE = 10_000;

async function inserirEmLotes(tx: Executor, sql: string, linhas: unknown[][]) {
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE);
    // Uma lista por coluna: unnest transforma tudo em linhas com um só comando.
    await tx.query(sql, lote[0]!.map((_, coluna) => lote.map((linha) => linha[coluna])));
  }
}

/** Carrega o arquivo de lugares, se esta versão dele ainda não estiver no banco. Devolve se carregou. */
export async function importarLugares(banco: Banco, arquivo?: Buffer): Promise<boolean> {
  const compactado = arquivo ?? (await readFile(ARQUIVO));
  const versao = createHash('sha256').update(compactado).digest('hex');
  return emTransacao(banco, async (tx) => {
    await tx.query('SET LOCAL statement_timeout = 0');
    await tx.query('SELECT pg_advisory_xact_lock($1)', [TRAVA]);
    const { rowCount } = await tx.query("SELECT 1 FROM dados_importados WHERE nome = 'lugares' AND versao = $1", [versao]);
    if (rowCount) return false;

    const estados: unknown[][] = [], cidades: unknown[][] = [], nomes: unknown[][] = [];
    for (const linha of (await promisify(gunzip)(compactado)).toString().split('\n')) {
      const [tipo, ...c] = linha.split('\t');
      if (tipo === 'E') estados.push(c);
      if (tipo !== 'C') continue;
      const [id, pais, estado, nome, lat, lon, populacao, buscas, fuso] = c;
      cidades.push([id, pais, estado || null, nome, lat, lon, populacao, fuso]);
      for (const busca of buscas ? buscas.split('|') : []) nomes.push([id, pais, busca]);
    }

    // Tudo na mesma transação: quem estiver usando o app continua vendo os dados antigos até o fim.
    await tx.query('DELETE FROM cidades');
    await tx.query('DELETE FROM estados');
    await inserirEmLotes(tx, 'INSERT INTO estados (pais, codigo, nome) SELECT * FROM unnest($1::text[], $2::text[], $3::text[])', estados);
    await inserirEmLotes(
      tx,
      `INSERT INTO cidades (id, pais, estado, nome, lat, lon, populacao, fuso)
       SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::float8[], $6::float8[], $7::int[], $8::text[])`,
      cidades,
    );
    await inserirEmLotes(tx, 'INSERT INTO nomes_de_cidade (cidade_id, pais, busca) SELECT * FROM unnest($1::int[], $2::text[], $3::text[])', nomes);
    await tx.query("INSERT INTO dados_importados VALUES ('lugares', $1) ON CONFLICT (nome) DO UPDATE SET versao = $1", [versao]);
    // Sem estatísticas novas, o Postgres pode escolher um plano ruim logo depois da carga.
    await tx.query('ANALYZE estados, cidades, nomes_de_cidade');
    return true;
  });
}
