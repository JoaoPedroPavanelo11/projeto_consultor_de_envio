import { readdir, readFile } from 'node:fs/promises';
import { emTransacao, type Banco } from './banco.js';

const PASTA = new URL('../../migrations/', import.meta.url);
const TRAVA = 727_001;

const listarArquivos = async () => (await readdir(PASTA)).filter((a) => a.endsWith('.sql')).sort();

/** Aplica, em ordem, os arquivos .sql que ainda não rodaram neste banco. */
export async function migrar(banco: Banco): Promise<void> {
  const arquivos = await listarArquivos();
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

/** Em produção o app não altera tabelas: só confere se a migração já rodou. */
export async function exigirMigrado(banco: Banco): Promise<void> {
  const { rows: [tabela] } = await banco.query<{ existe: boolean }>("SELECT to_regclass('migracoes') IS NOT NULL AS existe");
  const { rows } = tabela?.existe ? await banco.query<{ arquivo: string }>('SELECT arquivo FROM migracoes') : { rows: [] };
  const aplicadas = new Set(rows.map((r) => r.arquivo));
  const faltam = (await listarArquivos()).filter((a) => !aplicadas.has(a));
  if (faltam.length) throw new Error(`Rode a migração antes de subir o app. Faltam: ${faltam.join(', ')}`);
}
