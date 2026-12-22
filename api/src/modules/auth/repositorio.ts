import type { Executor } from '../../shared/banco.js';

export type Usuario = { id: string; nome: string; email: string | null; visitante: boolean; segundoFator: boolean };

const COLUNAS = 'u.id, u.nome, u.email, u.visitante, u.totp_ativo AS "segundoFator"';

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

export async function buscarHashDaSenha(db: Executor, usuarioId: string): Promise<string | null> {
  const { rows } = await db.query<{ senha_hash: string | null }>('SELECT senha_hash FROM usuarios WHERE id = $1', [usuarioId]);
  return rows[0]?.senha_hash ?? null;
}

export async function trocarHashDaSenha(db: Executor, usuarioId: string, senhaHash: string) {
  await db.query('UPDATE usuarios SET senha_hash = $2 WHERE id = $1', [usuarioId, senhaHash]);
}

export async function apagarSessoesDoUsuario(db: Executor, usuarioId: string) {
  await db.query('DELETE FROM sessoes WHERE usuario_id = $1', [usuarioId]);
}

/** Sessões e códigos vão junto (ON DELETE CASCADE). */
export async function apagarUsuario(db: Executor, usuarioId: string) {
  await db.query('DELETE FROM usuarios WHERE id = $1', [usuarioId]);
}

/** Toda sessão dura no máximo 7 dias; a de uma conta também acaba após 24 h sem uso. */
export async function inserirSessao(db: Executor, tokenHash: Buffer, usuario: Usuario) {
  await db.query(
    `INSERT INTO sessoes (token_hash, usuario_id, expira_em, inativa_em)
     VALUES ($1, $2, now() + interval '7 days', CASE WHEN $3 THEN NULL ELSE now() + interval '24 hours' END)`,
    [tokenHash, usuario.id, usuario.visitante],
  );
}

export async function buscarPorSessao(db: Executor, tokenHash: Buffer): Promise<Usuario | null> {
  const { rows } = await db.query<Usuario & { renovar: boolean }>(
    `SELECT ${COLUNAS}, coalesce(s.inativa_em < now() + interval '23 hours', false) AS renovar
     FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = $1 AND s.expira_em > now() AND (s.inativa_em IS NULL OR s.inativa_em > now())`,
    [tokenHash],
  );
  if (!rows[0]) return null;
  const { renovar, ...usuario } = rows[0];
  // No máximo uma escrita por hora por sessão, em vez de uma por pedido.
  if (renovar) await db.query("UPDATE sessoes SET inativa_em = now() + interval '24 hours' WHERE token_hash = $1", [tokenHash]);
  return usuario;
}

export async function apagarSessao(db: Executor, tokenHash: Buffer) {
  await db.query('DELETE FROM sessoes WHERE token_hash = $1', [tokenHash]);
}

/** Remove o que não serve mais: sessões vencidas, visitantes sem sessão e tentativas antigas. */
export async function limparExpirados(db: Executor) {
  await db.query('DELETE FROM sessoes WHERE expira_em <= now() OR inativa_em <= now()');
  await db.query(
    'DELETE FROM usuarios u WHERE u.visitante AND NOT EXISTS (SELECT 1 FROM sessoes s WHERE s.usuario_id = u.id)',
  );
  await db.query("DELETE FROM tentativas_login WHERE ultima_em < now() - interval '1 hour' AND liberado_em <= now()");
  await db.query('DELETE FROM tokens_email WHERE expira_em <= now()');
  await db.query('DELETE FROM cotas WHERE reinicia_em <= now()');
}
