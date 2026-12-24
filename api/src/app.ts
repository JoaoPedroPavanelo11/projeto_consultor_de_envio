import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import type { Contexto } from './modules/auth/contexto.js';
import { criarAuth } from './modules/auth/rotas.js';
import { rotasCodigos } from './modules/codigos/rotas.js';
import { rotasLugares } from './modules/lugares/rotas.js';
import type { BuscarQuadro } from './modules/mapa/quadros.js';
import { rotasMapa } from './modules/mapa/rotas.js';
import type { BuscarEstrada } from './modules/viagens/estradas.js';
import { rotasViagens } from './modules/viagens/rotas.js';
import { ErroHttp, tratarErros } from './shared/erros.js';
import { criarLimitadores, LIMITES_PADRAO, type Limites } from './shared/limites.js';
import { exigirMesmaOrigem } from './shared/origem.js';
import type { Redis } from './shared/redis.js';
import { servirSite } from './shared/site.js';

type Opcoes = { producao?: boolean; contas?: boolean; trustProxy?: number; limites?: Partial<Limites>; pastaDoSite?: string; redis?: Redis };

/** Os dois serviços de mapa de fora entram aqui, para os testes não dependerem deles. */
type Mapas = { buscarEstrada: BuscarEstrada; buscarQuadro: BuscarQuadro };

export function criarApp(ctx: Contexto & Mapas, { producao = false, contas = true, trustProxy = 0, limites, pastaDoSite, redis }: Opcoes = {}) {
  const app = express();
  const limitar = criarLimitadores({ ...LIMITES_PADRAO, ...limites }, redis);
  const auth = criarAuth(ctx, limitar, { producao, contas });

  app.set('trust proxy', trustProxy);
  app.use((_req, res, next) => {
    res.locals.pedido = randomUUID();
    next();
  });
  if (pastaDoSite) app.use(servirSite(pastaDoSite));

  // A API só devolve JSON: nenhum recurso pode ser carregado nem exibido em iframe.
  app.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
  app.use('/api', limitar.geral, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', exigirMesmaOrigem);
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  // ---- Público ----
  app.get('/api/saude', async (_req, res) => {
    await ctx.banco.query('SELECT 1');
    res.json({ ok: true });
  });
  app.use('/api/auth', auth.publicas);

  // ---- Daqui para baixo, só com login: uma rota nova já nasce protegida ----
  app.use('/api', auth.exigirLogin);
  app.use('/api/auth', auth.privadas);
  app.use('/api/codigos', rotasCodigos(ctx.banco, limitar));
  app.use('/api/lugares', rotasLugares(ctx.banco));
  app.use('/api/viagens', rotasViagens(ctx, limitar));
  app.use('/api/mapa', rotasMapa(ctx.buscarQuadro, limitar));

  app.use(() => {
    throw new ErroHttp(404, 'Não encontrado.');
  });
  app.use(tratarErros);
  return app;
}
