import type { Mensagem } from '../../shared/correio.js';

const RODAPE = '\n\nRota do Carteiro: simulador de rastreio. Nenhum pacote é enviado de verdade.';
const criar = (assunto: string, texto: string) => (para: string): Mensagem => ({ para, assunto, texto: texto + RODAPE });

// O token vai depois do #, parte que o navegador não envia ao servidor nem a outros sites.
export const confirmarCadastro = (site: string, token: string) =>
  criar('Confirme seu e-mail', `Para criar sua conta, abra o link abaixo e escolha uma senha. Ele vale por 1 hora.\n\n${site}/#cadastro=${token}\n\nSe não foi você, ignore este e-mail. Nenhuma conta será criada.`);

export const jaTemConta = (site: string) =>
  criar('Você já tem uma conta', `Alguém tentou criar uma conta com este e-mail, mas ela já existe. Se foi você, entre em:\n\n${site}\n\nEsqueceu a senha? Use "Esqueci minha senha" nessa página. Se não foi você, ignore este e-mail.`);

export const redefinirSenha = (site: string, token: string) =>
  criar('Redefina sua senha', `Para escolher uma nova senha, abra o link abaixo. Ele vale por 1 hora e só funciona uma vez.\n\n${site}/#senha=${token}\n\nSe não foi você, ignore este e-mail. Sua senha continua a mesma.`);

export const contaNaoExiste = (site: string) =>
  criar('Não encontramos sua conta', `Alguém pediu para redefinir a senha deste e-mail, mas não existe conta com ele. Se foi você, crie uma em:\n\n${site}\n\nSe não foi você, ignore este e-mail.`);

const aviso = (assunto: string, oQue: string) =>
  criar(assunto, `${oQue}\n\nSe não foi você, abra o site e use "Esqueci minha senha" agora: isso encerra todas as sessões.`);

export const senhaAlterada = aviso('Sua senha foi alterada', 'A senha da sua conta foi alterada, e as outras sessões foram encerradas.');
export const segundoFatorAtivado = aviso('Verificação em duas etapas ativada', 'Sua conta agora pede um código do aplicativo autenticador para entrar.');
export const segundoFatorDesativado = aviso('Verificação em duas etapas desativada', 'Sua conta não pede mais o código do aplicativo autenticador para entrar.');
export const codigoErrado = aviso('Tentativas de entrar na sua conta', 'Alguém acertou sua senha, mas errou várias vezes o código do aplicativo autenticador. O acesso foi bloqueado por alguns minutos.');
