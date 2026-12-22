import { emTransacao, type Executor } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import { hashDoToken, novoToken, type Contexto } from './contexto.js';
import { avisar, enviarPedido } from './envio.js';
import { comVaga } from './fila.js';
import * as mensagens from './mensagens.js';
import { exigirSenhaForte } from './politica-de-senha.js';
import * as repo from './repositorio.js';
import { exigirCodigo } from './segundo-fator.js';
import { conferirSenha, gerarHash } from './senha.js';
import { chaveDoEmail, registrarTentativa, zerarTentativas } from './tentativas.js';
import { apagarTokensDoEmail, criarToken, emailDoToken, gastarToken, type TipoDeToken } from './tokens.js';

export type Acesso = { usuario: repo.Usuario; token: string };

// ---------- Sessão ----------

export async function abrirSessao(db: Executor, usuario: repo.Usuario): Promise<Acesso> {
  const token = novoToken();
  await repo.inserirSessao(db, hashDoToken(token), usuario);
  return { usuario, token };
}

export const usuarioDaSessao = (ctx: Contexto, token: string) => repo.buscarPorSessao(ctx.banco, hashDoToken(token));
export const sair = (ctx: Contexto, token: string) => repo.apagarSessao(ctx.banco, hashDoToken(token));

export const entrarComoVisitante = (ctx: Contexto): Promise<Acesso> =>
  emTransacao(ctx.banco, async (tx) => abrirSessao(tx, await repo.inserirVisitante(tx)));

/** Toda conferência de senha passa por aqui, com o bloqueio por conta e a fila. */
async function senhaConfere({ banco }: Contexto, email: string, senha: string, hash: () => Promise<string | null>): Promise<boolean> {
  return comVaga(async () => {
    const chave = chaveDoEmail(email);
    const espera = await registrarTentativa(banco, chave);
    if (espera) throw new ErroHttp(429, 'Muitas tentativas nesta conta. Espere alguns minutos e tente de novo.', espera);
    const certa = await conferirSenha(senha, await hash());
    if (certa) await zerarTentativas(banco, chave);
    return certa;
  });
}

/** Devolve null quando a senha está certa, mas falta o código do segundo fator. */
export async function entrar(ctx: Contexto, dados: { email: string; senha: string; codigo?: string }): Promise<Acesso | null> {
  const encontrado = await repo.buscarPorEmail(ctx.banco, dados.email);
  const certa = await senhaConfere(ctx, dados.email, dados.senha, async () => encontrado?.senha_hash ?? null);
  if (!encontrado || !certa) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  const { senha_hash: _, ...usuario } = encontrado;
  if (usuario.segundoFator) {
    if (!dados.codigo) return null;
    await exigirCodigo(ctx, usuario, dados.codigo);
  }
  return abrirSessao(ctx.banco, usuario);
}

/** Antes de mudanças sensíveis: uma sessão roubada, sozinha, não basta. */
export async function confirmarSenha(ctx: Contexto, usuario: repo.Usuario, senha: string) {
  if (!usuario.email) throw new ErroHttp(403, 'Visitantes não têm senha. Crie uma conta para usar isto.');
  // 403, e não 401: a sessão continua válida.
  if (!(await senhaConfere(ctx, usuario.email, senha, () => repo.buscarHashDaSenha(ctx.banco, usuario.id)))) throw new ErroHttp(403, 'Senha incorreta.');
}

// ---------- Cadastro e senha ----------

/**
 * Envia sempre UM e-mail, exista a conta ou não: a tela e o tempo de resposta
 * são iguais, e só o dono da caixa de entrada descobre a diferença.
 */
export async function pedirCadastro(ctx: Contexto, email: string) {
  const existe = await repo.buscarPorEmail(ctx.banco, email);
  const criar = existe ? mensagens.jaTemConta(ctx.urlDoSite) : mensagens.confirmarCadastro(ctx.urlDoSite, await criarToken(ctx.banco, 'cadastro', email));
  await enviarPedido(ctx, criar(email));
}

export async function pedirNovaSenha(ctx: Contexto, email: string) {
  const existe = await repo.buscarPorEmail(ctx.banco, email);
  const criar = existe ? mensagens.redefinirSenha(ctx.urlDoSite, await criarToken(ctx.banco, 'senha', email)) : mensagens.contaNaoExiste(ctx.urlDoSite);
  await enviarPedido(ctx, criar(email));
}

const linkInvalido = () => new ErroHttp(410, 'Este link expirou ou já foi usado. Peça outro.');

/** Valida o link e a senha nova. Só calcula o hash (caro) para quem tem um link válido. */
async function prepararSenha(ctx: Contexto, tipo: TipoDeToken, token: string, senha: string) {
  const email = await emailDoToken(ctx.banco, tipo, token);
  if (!email) throw linkInvalido();
  await exigirSenhaForte(senha, email, ctx.senhaVazada);
  return { email, hash: await comVaga(() => gerarHash(senha)) };
}

/** A senha é escolhida depois de abrir o link, então ninguém prepara uma conta com o e-mail dos outros. */
export async function concluirCadastro(ctx: Contexto, dados: { token: string; nome: string; senha: string }): Promise<Acesso> {
  const { email, hash } = await prepararSenha(ctx, 'cadastro', dados.token, dados.senha);
  return emTransacao(ctx.banco, async (tx) => {
    if (!(await gastarToken(tx, 'cadastro', dados.token))) throw linkInvalido();
    const usuario = await repo.inserirConta(tx, dados.nome, email, hash);
    if (!usuario) throw new ErroHttp(409, 'Já existe uma conta com este e-mail.');
    await apagarTokensDoEmail(tx, email);
    return abrirSessao(tx, usuario);
  });
}

async function gravarSenhaNova(tx: Executor, usuario: repo.Usuario, email: string, hash: string) {
  await repo.trocarHashDaSenha(tx, usuario.id, hash);
  await repo.apagarSessoesDoUsuario(tx, usuario.id);
  await apagarTokensDoEmail(tx, email);
  // Quem recuperou a senha não fica preso no bloqueio causado por outra pessoa.
  await zerarTentativas(tx, chaveDoEmail(email));
}

/** Não entra direto: o login normal ainda pede o segundo fator, se houver. */
export async function redefinirSenha(ctx: Contexto, dados: { token: string; senha: string }) {
  const { email, hash } = await prepararSenha(ctx, 'senha', dados.token, dados.senha);
  await emTransacao(ctx.banco, async (tx) => {
    if (!(await gastarToken(tx, 'senha', dados.token))) throw linkInvalido();
    const usuario = await repo.buscarPorEmail(tx, email);
    if (!usuario) throw linkInvalido();
    await gravarSenhaNova(tx, usuario, email, hash);
  });
  await avisar(ctx, mensagens.senhaAlterada(email));
}

/** Encerra todas as sessões e devolve uma nova para quem trocou. */
export async function trocarSenha(ctx: Contexto, usuario: repo.Usuario, dados: { senhaAtual: string; senha: string }): Promise<Acesso> {
  await confirmarSenha(ctx, usuario, dados.senhaAtual);
  const email = usuario.email!;
  await exigirSenhaForte(dados.senha, email, ctx.senhaVazada);
  const hash = await comVaga(() => gerarHash(dados.senha));
  const acesso = await emTransacao(ctx.banco, async (tx) => {
    await gravarSenhaNova(tx, usuario, email, hash);
    return abrirSessao(tx, usuario);
  });
  await avisar(ctx, mensagens.senhaAlterada(email));
  return acesso;
}

export async function excluirConta(ctx: Contexto, usuario: repo.Usuario, senha: string | undefined) {
  if (usuario.email) {
    if (!senha) throw new ErroHttp(400, 'Informe a senha.');
    await confirmarSenha(ctx, usuario, senha);
    await apagarTokensDoEmail(ctx.banco, usuario.email);
  }
  await repo.apagarUsuario(ctx.banco, usuario.id);
}
