import { createHash, randomBytes } from 'node:crypto';
import { emTransacao, type Banco, type Executor } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import { comVaga } from './fila.js';
import { exigirSenhaForte, type SenhaVazada } from './politica-de-senha.js';
import * as repo from './repositorio.js';
import { conferirSenha, gerarHash } from './senha.js';
import { chaveDoEmail, registrarTentativa, zerarTentativas } from './tentativas.js';

type Acesso = { usuario: repo.Usuario; token: string };

const hashDoToken = (token: string) => createHash('sha256').update(token).digest();

async function abrirSessao(db: Executor, usuario: repo.Usuario): Promise<Acesso> {
  const token = randomBytes(32).toString('base64url');
  await repo.inserirSessao(db, hashDoToken(token), usuario);
  return { usuario, token };
}

/** Confere a senha respeitando o bloqueio da conta. Toda conferência de senha passa por aqui. */
async function senhaConfere(banco: Banco, email: string, senha: string, hash: () => Promise<string | null>): Promise<boolean> {
  return comVaga(async () => {
    const chave = chaveDoEmail(email);
    const espera = await registrarTentativa(banco, chave);
    if (espera) throw new ErroHttp(429, 'Muitas tentativas nesta conta. Espere alguns minutos e tente de novo.', espera);
    const certa = await conferirSenha(senha, await hash());
    if (certa) await zerarTentativas(banco, chave);
    return certa;
  });
}

export async function cadastrar(banco: Banco, dados: { nome: string; email: string; senha: string }, vazada: SenhaVazada): Promise<Acesso> {
  await exigirSenhaForte(dados.senha, dados.email, vazada);
  const hash = await comVaga(() => gerarHash(dados.senha));
  return emTransacao(banco, async (tx) => {
    const usuario = await repo.inserirConta(tx, dados.nome, dados.email, hash);
    if (!usuario) throw new ErroHttp(409, 'Já existe uma conta com este e-mail.');
    return abrirSessao(tx, usuario);
  });
}

export async function entrar(banco: Banco, dados: { email: string; senha: string }): Promise<Acesso> {
  const encontrado = await repo.buscarPorEmail(banco, dados.email);
  const certa = await senhaConfere(banco, dados.email, dados.senha, async () => encontrado?.senha_hash ?? null);
  if (!encontrado || !certa) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  const { senha_hash: _, ...usuario } = encontrado;
  return abrirSessao(banco, usuario);
}

export function entrarComoVisitante(banco: Banco): Promise<Acesso> {
  return emTransacao(banco, async (tx) => abrirSessao(tx, await repo.inserirVisitante(tx)));
}

/** Quem tem conta confirma a senha: uma sessão roubada não basta para apagar tudo. */
export async function excluirConta(banco: Banco, usuario: repo.Usuario, senha: string | undefined) {
  if (usuario.email) {
    if (!senha) throw new ErroHttp(400, 'Informe a senha.');
    const certa = await senhaConfere(banco, usuario.email, senha, () => repo.buscarHashDaSenha(banco, usuario.id));
    // 403, e não 401: a sessão continua válida.
    if (!certa) throw new ErroHttp(403, 'Senha incorreta.');
  }
  await repo.apagarUsuario(banco, usuario.id);
}

export const usuarioDaSessao = (banco: Banco, token: string) => repo.buscarPorSessao(banco, hashDoToken(token));

export const sair = (banco: Banco, token: string) => repo.apagarSessao(banco, hashDoToken(token));
