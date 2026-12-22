import type { Executor } from '../../shared/banco.js';

export type Codigo = { codigo: string; criadoEm: Date };

/** Devolve null se o código já existir (de qualquer usuário). */
export async function inserir(db: Executor, codigo: string, usuarioId: string): Promise<Codigo | null> {
  const { rows } = await db.query<Codigo>(
    `INSERT INTO codigos (codigo, usuario_id) VALUES ($1, $2)
     ON CONFLICT (codigo) DO NOTHING RETURNING codigo, criado_em AS "criadoEm"`,
    [codigo, usuarioId],
  );
  return rows[0] ?? null;
}

/** Trava o usuário até o fim da transação, para pedidos simultâneos não furarem o limite. */
export async function contarComTrava(tx: Executor, usuarioId: string): Promise<number> {
  await tx.query('SELECT 1 FROM usuarios WHERE id = $1 FOR UPDATE', [usuarioId]);
  const { rows } = await tx.query<{ total: number }>('SELECT count(*)::int AS total FROM codigos WHERE usuario_id = $1', [usuarioId]);
  return rows[0]!.total;
}

export async function pertenceAoUsuario(db: Executor, codigo: string, usuarioId: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT 1 FROM codigos WHERE codigo = $1 AND usuario_id = $2', [codigo, usuarioId]);
  return rowCount === 1;
}

/** Do mais novo para o mais antigo. */
export async function listar(db: Executor, usuarioId: string): Promise<Codigo[]> {
  const { rows } = await db.query<Codigo>(
    `SELECT codigo, criado_em AS "criadoEm" FROM codigos
     WHERE usuario_id = $1 ORDER BY criado_em DESC`,
    [usuarioId],
  );
  return rows;
}
