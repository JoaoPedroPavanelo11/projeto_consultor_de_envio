import { Router, type CookieOptions, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { Banco } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import type { Limitadores } from '../../shared/limites.js';
import type { Usuario } from './repositorio.js';
import * as servico from './servico.js';

const COOKIE = 'sessao';

const email = z.string('Informe o e-mail.').trim().toLowerCase().max(254, 'E-mail inválido.').pipe(z.email('E-mail inválido.'));
const esquemaCadastro = z.object({
  nome: z.string('Informe o nome.').trim().min(1, 'Informe o nome.').max(80, 'O nome pode ter até 80 caracteres.'),
  email,
  senha: z.string('Informe a senha.').min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(128, 'A senha pode ter até 128 caracteres.'),
});
const esquemaLogin = z.object({ email, senha: z.string('Informe a senha.').min(1, 'Informe a senha.').max(128, 'E-mail ou senha incorretos.') });

/** Só deixa passar quem está logado e põe o usuário em res.locals.usuario. */
export const exigirLogin = (banco: Banco): RequestHandler => async (req, res, next) => {
  const token = req.cookies[COOKIE];
  const usuario = typeof token === 'string' ? await servico.usuarioDaSessao(banco, token) : null;
  if (!usuario) throw new ErroHttp(401, 'Entre para continuar.');
  res.locals.usuario = usuario;
  next();
};

export function rotasAuth(banco: Banco, limitar: Limitadores, producao: boolean) {
  const rotas = Router();
  // httpOnly: JavaScript não lê o cookie. sameSite: outros sites não o enviam em POST.
  const opcoes: CookieOptions = { httpOnly: true, sameSite: 'lax', secure: producao, path: '/' };

  const responder = (res: Response, status: number, { usuario, token }: { usuario: Usuario; token: string }) =>
    res.cookie(COOKIE, token, { ...opcoes, maxAge: servico.DURACAO_SESSAO_MS }).status(status).json({ usuario });

  rotas.post('/cadastro', limitar.contasNovas, async (req, res) => {
    responder(res, 201, await servico.cadastrar(banco, esquemaCadastro.parse(req.body)));
  });

  rotas.post('/login', limitar.loginFalho, async (req, res) => {
    responder(res, 200, await servico.entrar(banco, esquemaLogin.parse(req.body)));
  });

  rotas.post('/visitante', limitar.contasNovas, async (_req, res) => {
    responder(res, 201, await servico.entrarComoVisitante(banco));
  });

  rotas.get('/eu', exigirLogin(banco), (_req, res) => {
    res.json({ usuario: res.locals.usuario });
  });

  rotas.post('/sair', async (req, res) => {
    const token = req.cookies[COOKIE];
    if (typeof token === 'string') await servico.sair(banco, token);
    res.clearCookie(COOKIE, opcoes).status(204).end();
  });

  return rotas;
}
