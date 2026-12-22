import type { Executor } from '../../shared/banco.js';

export type Usuario = { id: string; nome: string; email: string | null; visitante: boolean };

const COLUNAS = 'u.id, u.nome, u.email, u.visitante';

/** Devolve null se o e-mail já estiver em uso. */
export async function inserirConta(db: Executor, nome: string, email: string, senhaHash: string): Promise<Usuario | null> {
  const { rows } = await db.query<Usuario>(
    `INSERT INTO usuarios AS u (nome, email, senha_hash) VALUES ($1, $2, $3)
     ON CONFLICT (lower(email)) DO NOTHING RETURNING ${COLUNAS}`,
    [nome, email, senhaHash],
  );
  return rows[0] ?? null;
}

export async function inserirVisitante(db: Executor): Promise<Usuario> {
  const { rows } = await db.query<Usuario>(
    `INSERT INTO usuarios AS u (nome, visitante) VALUES ('Visitante', true) RETURNING ${COLUNAS}`,
  );
  return rows[0]!;
}

export async function buscarPorEmail(db: Executor, email: string) {
  const { rows } = await db.query<Usuario & { senha_hash: string }>(
    `SELECT ${COLUNAS}, u.senha_hash FROM usuarios u WHERE lower(u.email) = lower($1)`,
    [email],
  );
  return rows[0] ?? null;
}

export async function inserirSessao(db: Executor, tokenHash: Buffer, usuarioId: string, expiraEm: Date) {
  await db.query('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, $3)', [tokenHash, usuarioId, expiraEm]);
}

export async function buscarPorSessao(db: Executor, tokenHash: Buffer): Promise<Usuario | null> {
  const { rows } = await db.query<Usuario>(
    `SELECT ${COLUNAS} FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = $1 AND s.expira_em > now()`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function apagarSessao(db: Executor, tokenHash: Buffer) {
  await db.query('DELETE FROM sessoes WHERE token_hash = $1', [tokenHash]);
}

/** Remove sessões vencidas e visitantes que ninguém mais consegue acessar. */
export async function limparExpirados(db: Executor) {
  await db.query('DELETE FROM sessoes WHERE expira_em <= now()');
  await db.query(
    'DELETE FROM usuarios u WHERE u.visitante AND NOT EXISTS (SELECT 1 FROM sessoes s WHERE s.usuario_id = u.id)',
  );
}
