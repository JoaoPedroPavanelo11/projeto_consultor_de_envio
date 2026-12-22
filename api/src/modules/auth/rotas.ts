import { Router, type CookieOptions, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { Banco } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import type { Limitadores } from '../../shared/limites.js';
import { registrarPedido } from '../../shared/registro.js';
import type { SenhaVazada } from './politica-de-senha.js';
import type { Usuario } from './repositorio.js';
import * as servico from './servico.js';
import { chaveDoEmail } from './tentativas.js';

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

const email = z.string('Informe o e-mail.').trim().toLowerCase().max(254, 'E-mail inválido.').pipe(z.email('E-mail inválido.'));
const esquemaCadastro = z.object({
  nome: z
    .string('Informe o nome.')
    .trim()
    .min(1, 'Informe o nome.')
    .max(80, 'O nome pode ter até 80 caracteres.')
    .regex(/^\P{Cc}*$/u, 'O nome tem caracteres inválidos.'),
  email,
  // 15 é o mínimo do NIST e da OWASP para contas sem segundo fator.
  senha: z.string('Informe a senha.').min(15, 'A senha precisa ter pelo menos 15 caracteres.').max(128, 'A senha pode ter até 128 caracteres.'),
});
const esquemaLogin = z.object({ email, senha: z.string('Informe a senha.').min(1, 'Informe a senha.').max(128, 'E-mail ou senha incorretos.') });
const esquemaExclusao = z.object({ senha: z.string().max(128, 'Senha incorreta.').optional() });

export function criarAuth(banco: Banco, limitar: Limitadores, producao: boolean, senhaVazada: SenhaVazada) {
  // __Host-: o navegador só aceita o cookie via HTTPS e deste domínio exato.
  const nomeDoCookie = producao ? '__Host-sessao' : 'sessao';
  const opcoes: CookieOptions = { httpOnly: true, sameSite: 'strict', secure: producao, path: '/' };

  const tokenDe = (req: Request): string | null => {
    const token = req.cookies[nomeDoCookie];
    return typeof token === 'string' ? token : null;
  };

  /** Entrar sempre cria uma sessão nova e encerra a que o navegador tinha. */
  async function responder(req: Request, res: Response, status: number, evento: string, acesso: { usuario: Usuario; token: string }) {
    const anterior = tokenDe(req);
    if (anterior) await servico.sair(banco, anterior);
    registrarPedido('INFO', evento, req, res, { usuario: acesso.usuario.id });
    res.cookie(nomeDoCookie, acesso.token, { ...opcoes, maxAge: SETE_DIAS_MS }).status(status).json({ usuario: acesso.usuario });
  }

  const publicas = Router();

  publicas.post('/cadastro', limitar.contasNovas, async (req, res) => {
    await responder(req, res, 201, 'cadastro', await servico.cadastrar(banco, esquemaCadastro.parse(req.body), senhaVazada));
  });

  publicas.post('/login', limitar.loginFalho, async (req, res) => {
    const dados = esquemaLogin.parse(req.body);
    try {
      await responder(req, res, 200, 'login', await servico.entrar(banco, dados));
    } catch (erro) {
      // Parte do hash do e-mail: mostra tentativas repetidas na mesma conta sem expor o endereço.
      if (erro instanceof ErroHttp)
        registrarPedido('WARNING', 'login_falhou', req, res, { status: erro.status, conta: chaveDoEmail(dados.email).toString('hex').slice(0, 12) });
      throw erro;
    }
  });

  publicas.post('/visitante', limitar.contasNovas, async (req, res) => {
    await responder(req, res, 201, 'visitante', await servico.entrarComoVisitante(banco));
  });

  publicas.post('/sair', async (req, res) => {
    const token = tokenDe(req);
    if (token) await servico.sair(banco, token);
    res.clearCookie(nomeDoCookie, opcoes).status(204).end();
  });

  /** Só deixa passar quem está logado e põe o usuário em res.locals.usuario. */
  const exigirLogin: RequestHandler = async (req, res, next) => {
    const token = tokenDe(req);
    const usuario = token ? await servico.usuarioDaSessao(banco, token) : null;
    if (!usuario) {
      // Sem cookie é só alguém que ainda não entrou; com cookie inválido vale registrar.
      if (token) registrarPedido('WARNING', 'sessao_invalida', req, res);
      throw new ErroHttp(401, 'Entre para continuar.');
    }
    res.locals.usuario = usuario;
    next();
  };

  const privadas = Router();

  privadas.get('/eu', (_req, res) => {
    res.json({ usuario: res.locals.usuario });
  });

  privadas.post('/excluir-conta', async (req, res) => {
    const { senha } = esquemaExclusao.parse(req.body ?? {});
    try {
      await servico.excluirConta(banco, res.locals.usuario, senha);
    } catch (erro) {
      if (erro instanceof ErroHttp) registrarPedido('WARNING', 'exclusao_recusada', req, res, { status: erro.status });
      throw erro;
    }
    registrarPedido('INFO', 'conta_excluida', req, res);
    res.clearCookie(nomeDoCookie, opcoes).status(204).end();
  });

  return { publicas, exigirLogin, privadas };
}
