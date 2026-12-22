import { createHash, randomBytes } from 'node:crypto';
import { emTransacao, type Banco, type Executor } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import * as repo from './repositorio.js';
import { conferirSenha, gerarHash } from './senha.js';

export const DURACAO_SESSAO_MS = 7 * 24 * 60 * 60 * 1000;

type Acesso = { usuario: repo.Usuario; token: string };

const hashDoToken = (token: string) => createHash('sha256').update(token).digest();

async function abrirSessao(db: Executor, usuario: repo.Usuario): Promise<Acesso> {
  const token = randomBytes(32).toString('base64url');
  await repo.inserirSessao(db, hashDoToken(token), usuario.id, new Date(Date.now() + DURACAO_SESSAO_MS));
  return { usuario, token };
}

export async function cadastrar(banco: Banco, dados: { nome: string; email: string; senha: string }): Promise<Acesso> {
  const hash = await gerarHash(dados.senha);
  return emTransacao(banco, async (tx) => {
    const usuario = await repo.inserirConta(tx, dados.nome, dados.email, hash);
    if (!usuario) throw new ErroHttp(409, 'Já existe uma conta com este e-mail.');
    return abrirSessao(tx, usuario);
  });
}

export async function entrar(banco: Banco, dados: { email: string; senha: string }): Promise<Acesso> {
  const encontrado = await repo.buscarPorEmail(banco, dados.email);
  const senhaCerta = await conferirSenha(dados.senha, encontrado?.senha_hash ?? null);
  if (!encontrado || !senhaCerta) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  const { senha_hash: _, ...usuario } = encontrado;
  return abrirSessao(banco, usuario);
}

export function entrarComoVisitante(banco: Banco): Promise<Acesso> {
  return emTransacao(banco, async (tx) => abrirSessao(tx, await repo.inserirVisitante(tx)));
}

export const usuarioDaSessao = (banco: Banco, token: string) => repo.buscarPorSessao(banco, hashDoToken(token));

export const sair = (banco: Banco, token: string) => repo.apagarSessao(banco, hashDoToken(token));
