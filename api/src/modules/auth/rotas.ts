import { Router, type CookieOptions, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { ErroHttp } from '../../shared/erros.js';
import type { Limitadores } from '../../shared/limites.js';
import { registrarPedido } from '../../shared/registro.js';
import type { Contexto } from './contexto.js';
import * as segundoFator from './segundo-fator.js';
import * as servico from './servico.js';
import { chaveDoEmail } from './tentativas.js';

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

const email = z.string('Informe o e-mail.').trim().toLowerCase().max(254, 'E-mail inválido.').pipe(z.email('E-mail inválido.'));
const nome = z
  .string('Informe o nome.')
  .trim()
  .min(1, 'Informe o nome.')
  .max(80, 'O nome pode ter até 80 caracteres.')
  .regex(/^\P{Cc}*$/u, 'O nome tem caracteres inválidos.');
// 15 é o mínimo do NIST e da OWASP para contas sem segundo fator, que aqui é opcional.
const senhaNova = z.string('Informe a senha.').min(15, 'A senha precisa ter pelo menos 15 caracteres.').max(128, 'A senha pode ter até 128 caracteres.');
const senhaAtual = z.string('Informe a senha.').min(1, 'Informe a senha.').max(128, 'Senha incorreta.');
const codigo = z.string('Informe o código.').trim().min(1, 'Informe o código.').max(40, 'Código incorreto.');
const token = z.string('Link inválido.').max(100, 'Link inválido.');

const corpo = {
  email: z.object({ email }),
  login: z.object({ email, senha: senhaAtual, codigo: codigo.optional() }),
  concluirCadastro: z.object({ token, nome, senha: senhaNova }),
  redefinir: z.object({ token, senha: senhaNova }),
  trocarSenha: z.object({ senhaAtual, senha: senhaNova }),
  senha: z.object({ senha: senhaAtual }),
  codigo: z.object({ codigo }),
  senhaECodigo: z.object({ senha: senhaAtual, codigo }),
  excluir: z.object({ senha: senhaAtual.optional() }),
};

export function criarAuth(ctx: Contexto, limitar: Limitadores, { producao, contas }: { producao: boolean; contas: boolean }) {
  // __Host-: o navegador só aceita o cookie via HTTPS e deste domínio exato.
  const nomeDoCookie = producao ? '__Host-sessao' : 'sessao';
  const opcoes: CookieOptions = { httpOnly: true, sameSite: 'strict', secure: producao, path: '/' };

  const tokenDe = (req: Request): string | null => {
    const valor = req.cookies[nomeDoCookie];
    return typeof valor === 'string' ? valor : null;
  };

  /** Toda entrada cria uma sessão nova e encerra a que o navegador tinha. */
  async function iniciarSessao(req: Request, res: Response, acesso: servico.Acesso) {
    const anterior = tokenDe(req);
    if (anterior) await servico.sair(ctx, anterior);
    res.locals.usuario = acesso.usuario;
    res.cookie(nomeDoCookie, acesso.token, { ...opcoes, maxAge: SETE_DIAS_MS });
  }

  /** Registra o evento se der certo e "<evento>_recusado" se a regra de negócio negar. */
  const auditar = (evento: string, rota: (req: Request, res: Response) => Promise<unknown>): RequestHandler => async (req, res) => {
    try {
      await rota(req, res);
    } catch (erro) {
      if (erro instanceof ErroHttp) registrarPedido('WARNING', `${evento}_recusado`, req, res, { status: erro.status, conta: res.locals.conta });
      throw erro;
    }
    registrarPedido('INFO', res.locals.evento ?? evento, req, res, { conta: res.locals.conta });
  };

  const publicas = Router();

  /** O site pergunta isto antes de mostrar os botões de conta. */
  publicas.get('/opcoes', (_req, res) => {
    res.json({ contas });
  });

  // Sem servidor de e-mail, ninguém confirma nem recupera uma conta. Vale também para
  // as rotas privadas de senha e 2FA, porque este roteador roda antes do delas.
  if (!contas)
    publicas.use(['/login', '/cadastro', '/senha', '/2fa'], () => {
      throw new ErroHttp(404, 'Não encontrado.');
    });

  publicas.post('/visitante', limitar.contasNovas, auditar('visitante', async (req, res) => {
    const acesso = await servico.entrarComoVisitante(ctx);
    await iniciarSessao(req, res, acesso);
    res.status(201).json({ usuario: acesso.usuario });
  }));

  publicas.post('/login', limitar.loginFalho, auditar('login', async (req, res) => {
    const dados = corpo.login.parse(req.body);
    // Parte do hash do e-mail: mostra tentativas repetidas na mesma conta sem expor o endereço.
    res.locals.conta = chaveDoEmail(dados.email).toString('hex').slice(0, 12);
    const acesso = await servico.entrar(ctx, dados);
    if (!acesso) {
      res.locals.evento = 'login_aguardando_codigo';
      return res.json({ precisaCodigo: true });
    }
    await iniciarSessao(req, res, acesso);
    res.json({ usuario: acesso.usuario });
  }));

  publicas.post('/cadastro', limitar.emails, auditar('cadastro_pedido', async (req, res) => {
    await servico.pedirCadastro(ctx, corpo.email.parse(req.body).email);
    res.status(202).json({});
  }));

  publicas.post('/cadastro/concluir', auditar('cadastro', async (req, res) => {
    const acesso = await servico.concluirCadastro(ctx, corpo.concluirCadastro.parse(req.body));
    await iniciarSessao(req, res, acesso);
    res.status(201).json({ usuario: acesso.usuario });
  }));

  publicas.post('/senha/esqueci', limitar.emails, auditar('recuperacao_pedida', async (req, res) => {
    await servico.pedirNovaSenha(ctx, corpo.email.parse(req.body).email);
    res.status(202).json({});
  }));

  publicas.post('/senha/redefinir', auditar('senha_redefinida', async (req, res) => {
    await servico.redefinirSenha(ctx, corpo.redefinir.parse(req.body));
    res.status(204).end();
  }));

  publicas.post('/sair', async (req, res) => {
    const atual = tokenDe(req);
    if (atual) await servico.sair(ctx, atual);
    res.clearCookie(nomeDoCookie, opcoes).status(204).end();
  });

  /** Só deixa passar quem está logado e põe o usuário em res.locals.usuario. */
  const exigirLogin: RequestHandler = async (req, res, next) => {
    const atual = tokenDe(req);
    const usuario = atual ? await servico.usuarioDaSessao(ctx, atual) : null;
    if (!usuario) {
      // Sem cookie é só alguém que ainda não entrou; com cookie inválido vale registrar.
      if (atual) registrarPedido('WARNING', 'sessao_invalida', req, res);
      throw new ErroHttp(401, 'Entre para continuar.');
    }
    res.locals.usuario = usuario;
    next();
  };

  const privadas = Router();

  privadas.get('/eu', (_req, res) => {
    res.json({ usuario: res.locals.usuario });
  });

  privadas.post('/senha/trocar', auditar('senha_trocada', async (req, res) => {
    await iniciarSessao(req, res, await servico.trocarSenha(ctx, res.locals.usuario, corpo.trocarSenha.parse(req.body)));
    res.status(204).end();
  }));

  privadas.post('/2fa/iniciar', auditar('2fa_iniciado', async (req, res) => {
    await servico.confirmarSenha(ctx, res.locals.usuario, corpo.senha.parse(req.body).senha);
    res.json(await segundoFator.iniciar(ctx, res.locals.usuario));
  }));

  privadas.post('/2fa/ativar', auditar('2fa_ativado', async (req, res) => {
    const codigosReserva = await segundoFator.ativar(ctx, res.locals.usuario, corpo.codigo.parse(req.body).codigo);
    await iniciarSessao(req, res, await servico.abrirSessao(ctx.banco, { ...res.locals.usuario, segundoFator: true }));
    res.json({ codigosReserva });
  }));

  privadas.post('/2fa/desativar', auditar('2fa_desativado', async (req, res) => {
    const dados = corpo.senhaECodigo.parse(req.body);
    if (!res.locals.usuario.segundoFator) throw new ErroHttp(409, 'A verificação em duas etapas já está desativada.');
    await servico.confirmarSenha(ctx, res.locals.usuario, dados.senha);
    await segundoFator.exigirCodigo(ctx, res.locals.usuario, dados.codigo);
    await segundoFator.desativar(ctx, res.locals.usuario);
    res.status(204).end();
  }));

  privadas.post('/excluir-conta', auditar('conta_excluida', async (req, res) => {
    await servico.excluirConta(ctx, res.locals.usuario, corpo.excluir.parse(req.body ?? {}).senha);
    res.clearCookie(nomeDoCookie, opcoes).status(204).end();
  }));

  return { publicas, exigirLogin, privadas };
}
