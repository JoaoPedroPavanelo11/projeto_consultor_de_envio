import { rateLimit } from 'express-rate-limit';
import { registrarPedido } from './registro.js';

export type Limites = {
  /** Qualquer pedido à API, por IP, a cada minuto. */
  geral: number;
  /** Tentativas de login que falharam, por IP, a cada 15 min. */
  loginFalho: number;
  /** Pedidos que enviam e-mail (cadastro e recuperação), por IP, a cada hora. */
  emails: number;
  /** Visitantes criados, por IP, a cada hora. */
  contasNovas: number;
  /** Códigos gerados, por usuário, a cada minuto. */
  codigos: number;
  /** Rotas calculadas, por usuário, a cada minuto. */
  viagens: number;
};

export const LIMITES_PADRAO: Limites = { geral: 300, loginFalho: 10, emails: 10, contasNovas: 30, codigos: 20, viagens: 30 };

const MINUTO = 60_000;

// A contagem fica na memória de cada cópia do app. Com várias cópias, o limite
// real é multiplicado; o Redis (etapa 4) passa a guardar essa contagem. O
// bloqueio por conta (modules/auth/tentativas.ts) e as cotas de e-mail
// (shared/cotas.ts) já ficam no banco.
const criar = (nome: string, opcoes: Parameters<typeof rateLimit>[0]) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      registrarPedido('WARNING', 'limite_excedido', req, res, { limite: nome });
      res.status(429).json({ erro: 'Muitas tentativas. Espere um pouco e tente de novo.' });
    },
    ...opcoes,
  });

export const criarLimitadores = (limites: Limites) => ({
  geral: criar('geral', { windowMs: MINUTO, limit: limites.geral }),
  loginFalho: criar('loginFalho', { windowMs: 15 * MINUTO, limit: limites.loginFalho, skipSuccessfulRequests: true }),
  emails: criar('emails', { windowMs: 60 * MINUTO, limit: limites.emails }),
  contasNovas: criar('contasNovas', { windowMs: 60 * MINUTO, limit: limites.contasNovas }),
  codigos: criar('codigos', { windowMs: MINUTO, limit: limites.codigos, keyGenerator: (_req, res) => res.locals.usuario.id }),
  viagens: criar('viagens', { windowMs: MINUTO, limit: limites.viagens, keyGenerator: (_req, res) => res.locals.usuario.id }),
});

export type Limitadores = ReturnType<typeof criarLimitadores>;
