import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { consultarVazamentos, type SenhaVazada } from './modules/auth/politica-de-senha.js';
import { criarAuth } from './modules/auth/rotas.js';
import { rotasCodigos } from './modules/codigos/rotas.js';
import type { Banco } from './shared/banco.js';
import { ErroHttp, tratarErros } from './shared/erros.js';
import { criarLimitadores, LIMITES_PADRAO, type Limites } from './shared/limites.js';
import { exigirMesmaOrigem } from './shared/origem.js';

type Opcoes = { producao?: boolean; trustProxy?: number; limites?: Partial<Limites>; senhaVazada?: SenhaVazada };

export function criarApp(banco: Banco, { producao = false, trustProxy = 0, limites, senhaVazada = consultarVazamentos }: Opcoes = {}) {
  const app = express();
  const limitar = criarLimitadores({ ...LIMITES_PADRAO, ...limites });
  const auth = criarAuth(banco, limitar, producao, senhaVazada);

  app.set('trust proxy', trustProxy);
  app.use((_req, res, next) => {
    res.locals.pedido = randomUUID();
    next();
  });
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
    await banco.query('SELECT 1');
    res.json({ ok: true });
  });
  app.use('/api/auth', auth.publicas);

  // ---- Daqui para baixo, só com login: uma rota nova já nasce protegida ----
  app.use('/api', auth.exigirLogin);
  app.use('/api/auth', auth.privadas);
  app.use('/api/codigos', rotasCodigos(banco, limitar));

  app.use(() => {
    throw new ErroHttp(404, 'Não encontrado.');
  });
  app.use(tratarErros);
  return app;
}
