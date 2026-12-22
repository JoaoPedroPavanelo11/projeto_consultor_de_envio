import { createHash } from 'node:crypto';
import type { Executor } from '../../shared/banco.js';

const LIVRES = 5;
const PRIMEIRA_ESPERA_S = 30;
const ESPERA_MAXIMA_S = 15 * 60;

export const chaveDoEmail = (email: string) => createHash('sha256').update(email).digest();
/** Contagem separada: acertar a senha não pode zerar os erros de código. */
export const chaveDoSegundoFator = (usuarioId: string) => createHash('sha256').update(`2fa:${usuarioId}`).digest();

/**
 * Conta a tentativa ANTES de conferir a senha, em um único comando: cem
 * tentativas simultâneas não passam todas antes da primeira ser contada.
 * A partir da 5ª, cada uma dobra a espera (30 s, 1 min... até 15 min).
 * Devolve quantos segundos faltam, ou 0 se pode tentar.
 */
export async function registrarTentativa(db: Executor, chave: Buffer): Promise<number> {
  const { rowCount } = await db.query(
    `INSERT INTO tentativas_login AS t (chave, falhas, ultima_em, liberado_em) VALUES ($1, 1, now(), now())
     ON CONFLICT (chave) DO UPDATE SET
       falhas = CASE WHEN t.ultima_em < now() - interval '1 hour' THEN 1 ELSE t.falhas + 1 END,
       ultima_em = now(),
       liberado_em = now() + CASE
         WHEN t.ultima_em < now() - interval '1 hour' OR t.falhas + 1 < $2 THEN interval '0'
         ELSE make_interval(secs => least($3 * power(2, least(t.falhas + 1 - $2, 20)), $4)) END
     WHERE t.liberado_em <= now()`,
    [chave, LIVRES, PRIMEIRA_ESPERA_S, ESPERA_MAXIMA_S],
  );
  if (rowCount) return 0;
  const { rows } = await db.query<{ faltam: number }>(
    'SELECT ceil(extract(epoch FROM liberado_em - now()))::int AS faltam FROM tentativas_login WHERE chave = $1',
    [chave],
  );
  return Math.max(1, rows[0]?.faltam ?? 1);
}

export async function zerarTentativas(db: Executor, chave: Buffer) {
  await db.query('DELETE FROM tentativas_login WHERE chave = $1', [chave]);
}
