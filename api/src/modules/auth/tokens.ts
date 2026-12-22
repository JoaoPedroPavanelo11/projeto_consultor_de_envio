import type { Executor } from '../../shared/banco.js';
import { hashDoToken, novoToken } from './contexto.js';

export type TipoDeToken = 'cadastro' | 'senha';

export async function criarToken(db: Executor, tipo: TipoDeToken, email: string): Promise<string> {
  const token = novoToken();
  await db.query("INSERT INTO tokens_email (token_hash, tipo, email, expira_em) VALUES ($1, $2, $3, now() + interval '1 hour')", [hashDoToken(token), tipo, email]);
  return token;
}

/** Consulta sem gastar: uma senha recusada não obriga a pedir outro link. */
export async function emailDoToken(db: Executor, tipo: TipoDeToken, token: string): Promise<string | null> {
  const { rows } = await db.query<{ email: string }>(
    'SELECT email FROM tokens_email WHERE token_hash = $1 AND tipo = $2 AND expira_em > now()',
    [hashDoToken(token), tipo],
  );
  return rows[0]?.email ?? null;
}

/** Só um pedido consegue gastar o token, mesmo com vários ao mesmo tempo. */
export async function gastarToken(db: Executor, tipo: TipoDeToken, token: string): Promise<boolean> {
  const { rowCount } = await db.query('DELETE FROM tokens_email WHERE token_hash = $1 AND tipo = $2 AND expira_em > now()', [hashDoToken(token), tipo]);
  return rowCount === 1;
}

export async function apagarTokensDoEmail(db: Executor, email: string) {
  await db.query('DELETE FROM tokens_email WHERE email = $1', [email]);
}
