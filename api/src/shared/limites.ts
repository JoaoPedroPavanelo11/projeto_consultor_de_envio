import { rateLimit } from 'express-rate-limit';
import { contagemCompartilhada } from './contagem.js';
import type { Redis } from './redis.js';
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
  /** Pedaços do mapa de ruas, por usuário, a cada minuto. */
  quadros: number;
};

export const LIMITES_PADRAO: Limites = { geral: 900, loginFalho: 10, emails: 10, contasNovas: 30, codigos: 20, viagens: 30, quadros: 400 };

const MINUTO = 60_000;

const criar = (redis: Redis | undefined, nome: string, opcoes: Parameters<typeof rateLimit>[0]) =>
  rateLimit({
    // Sem Redis, cada cópia do app conta na própria memória, e o limite real é multiplicado por elas.
    store: redis && contagemCompartilhada(redis, `limite:${nome}:`),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      registrarPedido('WARNING', 'limite_excedido', req, res, { limite: nome });
      res.status(429).json({ erro: 'Muitas tentativas. Espere um pouco e tente de novo.' });
    },
    ...opcoes,
  });

export const criarLimitadores = (limites: Limites, redis?: Redis) => ({
  geral: criar(redis, 'geral', { windowMs: MINUTO, limit: limites.geral }),
  loginFalho: criar(redis, 'loginFalho', { windowMs: 15 * MINUTO, limit: limites.loginFalho, skipSuccessfulRequests: true }),
  emails: criar(redis, 'emails', { windowMs: 60 * MINUTO, limit: limites.emails }),
  contasNovas: criar(redis, 'contasNovas', { windowMs: 60 * MINUTO, limit: limites.contasNovas }),
  codigos: criar(redis, 'codigos', { windowMs: MINUTO, limit: limites.codigos, keyGenerator: (_req, res) => res.locals.usuario.id }),
  viagens: criar(redis, 'viagens', { windowMs: MINUTO, limit: limites.viagens, keyGenerator: (_req, res) => res.locals.usuario.id }),
  quadros: criar(redis, 'quadros', { windowMs: MINUTO, limit: limites.quadros, keyGenerator: (_req, res) => res.locals.usuario.id }),
});

export type Limitadores = ReturnType<typeof criarLimitadores>;
