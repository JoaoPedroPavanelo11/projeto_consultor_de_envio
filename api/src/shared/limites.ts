import { rateLimit } from 'express-rate-limit';

export type Limites = {
  /** Tentativas de login que falharam, por IP, a cada 15 min. */
  loginFalho: number;
  /** Contas criadas (cadastro + visitante), por IP, a cada hora. */
  contasNovas: number;
  /** Códigos gerados, por usuário, a cada minuto. */
  codigos: number;
};

export const LIMITES_PADRAO: Limites = { loginFalho: 10, contasNovas: 30, codigos: 20 };

const MINUTO = 60_000;

// A contagem fica na memória de cada cópia do app. Com várias cópias, o limite
// real é multiplicado; o Redis (etapa 4) passa a guardar essa contagem.
const base = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { erro: 'Muitas tentativas. Espere um pouco e tente de novo.' },
} as const;

export const criarLimitadores = (limites: Limites) => ({
  loginFalho: rateLimit({ ...base, windowMs: 15 * MINUTO, limit: limites.loginFalho, skipSuccessfulRequests: true }),
  contasNovas: rateLimit({ ...base, windowMs: 60 * MINUTO, limit: limites.contasNovas }),
  codigos: rateLimit({
    ...base,
    windowMs: MINUTO,
    limit: limites.codigos,
    keyGenerator: (_req, res) => res.locals.usuario.id,
  }),
});

export type Limitadores = ReturnType<typeof criarLimitadores>;
