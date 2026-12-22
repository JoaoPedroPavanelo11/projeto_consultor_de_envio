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

/** Os 100 códigos mais recentes do usuário. */
export async function listar(db: Executor, usuarioId: string): Promise<Codigo[]> {
  const { rows } = await db.query<Codigo>(
    `SELECT codigo, criado_em AS "criadoEm" FROM codigos
     WHERE usuario_id = $1 ORDER BY criado_em DESC LIMIT 100`,
    [usuarioId],
  );
  return rows;
}
