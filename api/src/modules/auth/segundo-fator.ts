import { createHash, randomInt } from 'node:crypto';
import { emTransacao, type Executor } from '../../shared/banco.js';
import { cifrar, decifrar } from '../../shared/cifra.js';
import { usarCota } from '../../shared/cotas.js';
import { ErroHttp } from '../../shared/erros.js';
import type { Contexto } from './contexto.js';
import { avisar } from './envio.js';
import * as mensagens from './mensagens.js';
import * as repo from './repositorio.js';
import { chaveDoSegundoFator, registrarTentativa, zerarTentativas } from './tentativas.js';
import { base32, conferirTotp, enderecoOtp, novoSegredo } from './totp.js';

const DIA_S = 24 * 60 * 60;
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 16 caracteres = 80 bits: aleatório o bastante para um hash simples bastar. */
const novoCodigoReserva = () =>
  Array.from({ length: 16 }, () => LETRAS[randomInt(LETRAS.length)]).join('').replace(/(.{4})(?=.)/g, '$1-');
const normalizar = (codigo: string) => codigo.toUpperCase().replace(/[\s-]/g, '');
const hashReserva = (codigo: string) => createHash('sha256').update(normalizar(codigo)).digest();

async function segredoDe(ctx: Contexto, usuarioId: string, ativo: boolean): Promise<Buffer | null> {
  const { rows } = await ctx.banco.query<{ totp_segredo: Buffer | null }>(
    'SELECT totp_segredo FROM usuarios WHERE id = $1 AND totp_ativo = $2',
    [usuarioId, ativo],
  );
  return rows[0]?.totp_segredo ? decifrar(ctx.chaveSegredos, rows[0].totp_segredo, usuarioId) : null;
}

/** Cada código serve uma vez: só aceita passos depois do último usado. */
async function gastarPasso(db: Executor, usuarioId: string, passo: number): Promise<boolean> {
  const { rowCount } = await db.query('UPDATE usuarios SET totp_ultimo_passo = $2 WHERE id = $1 AND totp_ultimo_passo < $2', [usuarioId, passo]);
  return rowCount === 1;
}

async function codigoConfere(ctx: Contexto, usuarioId: string, codigo: string): Promise<boolean> {
  const limpo = normalizar(codigo);
  if (/^\d{6}$/.test(limpo)) {
    const segredo = await segredoDe(ctx, usuarioId, true);
    const passo = segredo && conferirTotp(segredo, limpo);
    return passo !== null && gastarPasso(ctx.banco, usuarioId, passo);
  }
  const { rowCount } = await ctx.banco.query('DELETE FROM codigos_reserva WHERE usuario_id = $1 AND hash = $2', [usuarioId, hashReserva(limpo)]);
  return rowCount === 1;
}

/** Lança erro se o código (do aplicativo ou de reserva) não valer. */
export async function exigirCodigo(ctx: Contexto, usuario: repo.Usuario, codigo: string) {
  const chave = chaveDoSegundoFator(usuario.id);
  const espera = await registrarTentativa(ctx.banco, chave);
  if (espera) {
    // Quem chegou até aqui sabe a senha: vale avisar o dono, uma vez por dia.
    if (usuario.email && (await usarCota(ctx.banco, `aviso-2fa:${usuario.id}`, 1, DIA_S))) await avisar(ctx, mensagens.codigoErrado(usuario.email));
    throw new ErroHttp(429, 'Muitos códigos errados. Espere alguns minutos e tente de novo.', espera);
  }
  if (!(await codigoConfere(ctx, usuario.id, codigo))) throw new ErroHttp(403, 'Código incorreto ou já usado.');
  await zerarTentativas(ctx.banco, chave);
}

/** Guarda um segredo novo, ainda sem efeito, para mostrar no aplicativo. */
export async function iniciar(ctx: Contexto, usuario: repo.Usuario) {
  const segredo = novoSegredo();
  const { rowCount } = await ctx.banco.query('UPDATE usuarios SET totp_segredo = $2 WHERE id = $1 AND NOT totp_ativo AND NOT visitante', [
    usuario.id,
    cifrar(ctx.chaveSegredos, segredo, usuario.id),
  ]);
  if (!rowCount) throw new ErroHttp(409, 'A verificação em duas etapas já está ativa.');
  return { segredo: base32(segredo), endereco: enderecoOtp(segredo, usuario.email!) };
}

/** O primeiro código prova que o aplicativo foi configurado. Encerra as outras sessões. */
export async function ativar(ctx: Contexto, usuario: repo.Usuario, codigo: string): Promise<string[]> {
  const segredo = await segredoDe(ctx, usuario.id, false);
  if (!segredo) throw new ErroHttp(409, 'Comece a configuração de novo.');
  const passo = conferirTotp(segredo, normalizar(codigo));
  if (passo === null) throw new ErroHttp(400, 'Código incorreto. Confira o aplicativo e a hora do celular.');
  const codigos = Array.from({ length: 10 }, novoCodigoReserva);
  await emTransacao(ctx.banco, async (tx) => {
    const { rowCount } = await tx.query('UPDATE usuarios SET totp_ativo = true, totp_ultimo_passo = $2 WHERE id = $1 AND NOT totp_ativo', [usuario.id, passo]);
    if (!rowCount) throw new ErroHttp(409, 'A verificação em duas etapas já está ativa.');
    await tx.query('INSERT INTO codigos_reserva (usuario_id, hash) SELECT $1, unnest($2::bytea[])', [usuario.id, codigos.map(hashReserva)]);
    await repo.apagarSessoesDoUsuario(tx, usuario.id);
  });
  await avisar(ctx, mensagens.segundoFatorAtivado(usuario.email!));
  return codigos;
}

export async function desativar(ctx: Contexto, usuario: repo.Usuario) {
  await emTransacao(ctx.banco, async (tx) => {
    await tx.query('UPDATE usuarios SET totp_ativo = false, totp_segredo = NULL WHERE id = $1', [usuario.id]);
    await tx.query('DELETE FROM codigos_reserva WHERE usuario_id = $1', [usuario.id]);
  });
  await avisar(ctx, mensagens.segundoFatorDesativado(usuario.email!));
}
