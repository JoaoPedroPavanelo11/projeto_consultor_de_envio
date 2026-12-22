import { readdir, readFile } from 'node:fs/promises';
import { emTransacao, type Banco } from './banco.js';

const PASTA = new URL('../../migrations/', import.meta.url);
const TRAVA = 727_001;

/** Aplica, em ordem, os arquivos .sql que ainda não rodaram neste banco. */
export async function migrar(banco: Banco): Promise<void> {
  const arquivos = (await readdir(PASTA)).filter((a) => a.endsWith('.sql')).sort();
  await emTransacao(banco, async (tx) => {
    await tx.query('SET LOCAL statement_timeout = 0');
    // Se várias cópias do app subirem juntas, só uma migra por vez.
    await tx.query('SELECT pg_advisory_xact_lock($1)', [TRAVA]);
    await tx.query('CREATE TABLE IF NOT EXISTS migracoes (arquivo text PRIMARY KEY)');
    const { rows } = await tx.query<{ arquivo: string }>('SELECT arquivo FROM migracoes');
    const aplicadas = new Set(rows.map((r) => r.arquivo));
    for (const arquivo of arquivos) {
      if (aplicadas.has(arquivo)) continue;
      await tx.query(await readFile(new URL(arquivo, PASTA), 'utf8'));
      await tx.query('INSERT INTO migracoes (arquivo) VALUES ($1)', [arquivo]);
    }
  });
}
