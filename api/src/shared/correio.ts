import { createTransport } from 'nodemailer';

export type Mensagem = { para: string; assunto: string; texto: string };
export type Correio = (mensagem: Mensagem) => Promise<void>;

export function criarCorreio(smtpUrl: string, remetente: string): Correio {
  const url = new URL(smtpUrl);
  const transporte = createTransport({
    host: url.hostname,
    port: Number(url.port) || (url.protocol === 'smtps:' ? 465 : 587),
    secure: url.protocol === 'smtps:',
    auth: url.username ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) } : undefined,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 8_000,
  });
  return async ({ para, assunto, texto }) => {
    await transporte.sendMail({ from: remetente, to: { name: '', address: para }, subject: assunto, text: texto });
  };
}
