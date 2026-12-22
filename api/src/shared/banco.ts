import pg from 'pg';
import { registrar } from './registro.js';

export type Banco = pg.Pool;
/** Aceita tanto o pool quanto um cliente dentro de uma transação. */
export type Executor = Pick<pg.Pool, 'query'> | pg.PoolClient;

export function criarBanco(url: string, max = 10): Banco {
  const banco = new pg.Pool({ connectionString: url, max, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
  // Sem este ouvinte, uma conexão ociosa que cai derruba o processo inteiro.
  banco.on('error', (erro) => registrar('ERROR', 'conexao_com_banco_caiu', { mensagem: erro.message }));
  return banco;
}

export async function emTransacao<T>(banco: Banco, fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const tx = await banco.connect();
  let falhaNoRollback: Error | undefined;
  try {
    await tx.query('BEGIN');
    const resultado = await fn(tx);
    await tx.query('COMMIT');
    return resultado;
  } catch (erro) {
    await tx.query('ROLLBACK').catch((e: Error) => { falhaNoRollback = e; });
    throw erro;
  } finally {
    tx.release(falhaNoRollback);
  }
}
