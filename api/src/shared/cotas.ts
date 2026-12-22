import type { Executor } from './banco.js';

/** Usa uma unidade da cota. Devolve false se ela já acabou nesta janela de tempo. */
export async function usarCota(db: Executor, chave: string, maximo: number, janelaSegundos: number): Promise<boolean> {
  const { rowCount } = await db.query(
    `INSERT INTO cotas AS c (chave, usados, reinicia_em) VALUES ($1, 1, now() + make_interval(secs => $3))
     ON CONFLICT (chave) DO UPDATE SET
       usados = CASE WHEN c.reinicia_em <= now() THEN 1 ELSE c.usados + 1 END,
       reinicia_em = CASE WHEN c.reinicia_em <= now() THEN excluded.reinicia_em ELSE c.reinicia_em END
     WHERE c.reinicia_em <= now() OR c.usados < $2`,
    [chave, maximo, janelaSegundos],
  );
  return rowCount === 1;
}
