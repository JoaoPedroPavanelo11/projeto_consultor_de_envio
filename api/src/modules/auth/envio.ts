import type { Mensagem } from '../../shared/correio.js';
import { usarCota } from '../../shared/cotas.js';
import { ErroHttp } from '../../shared/erros.js';
import { registrar } from '../../shared/registro.js';
import type { Contexto } from './contexto.js';
import { chaveDoEmail } from './tentativas.js';

const HORA_S = 60 * 60;
const POR_ENDERECO_POR_HORA = 5;

async function enviar(ctx: Contexto, mensagem: Mensagem): Promise<boolean> {
  if (!(await usarCota(ctx.banco, 'emails-do-dia', ctx.emailsPorDia, 24 * HORA_S))) {
    registrar('ERROR', 'cota_de_emails_esgotada');
    return false;
  }
  try {
    await ctx.correio(mensagem);
    return true;
  } catch (erro) {
    // A mensagem de erro do servidor de e-mail pode trazer o endereço: fica só o código.
    const { code, responseCode } = erro as { code?: string; responseCode?: number };
    registrar('ERROR', 'envio_de_email_falhou', { codigo: code, resposta: responseCode });
    return false;
  }
}

/** Pedido por alguém sem login. O limite por endereço evita encher a caixa de terceiros. */
export async function enviarPedido(ctx: Contexto, mensagem: Mensagem) {
  const chave = `email:${chaveDoEmail(mensagem.para).toString('hex')}`;
  if (!(await usarCota(ctx.banco, chave, POR_ENDERECO_POR_HORA, HORA_S))) return registrar('WARNING', 'limite_de_emails_por_endereco');
  if (!(await enviar(ctx, mensagem))) throw new ErroHttp(503, 'Não conseguimos enviar o e-mail agora. Tente de novo mais tarde.');
}

/** Aviso ao dono da conta. Se falhar, a ação que o causou continua valendo. */
export async function avisar(ctx: Contexto, mensagem: Mensagem) {
  await enviar(ctx, mensagem);
}
