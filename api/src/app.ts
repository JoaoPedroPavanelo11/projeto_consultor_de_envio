import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { rotasAuth } from './modules/auth/rotas.js';
import { rotasCodigos } from './modules/codigos/rotas.js';
import type { Banco } from './shared/banco.js';
import { ErroHttp, tratarErros } from './shared/erros.js';
import { criarLimitadores, LIMITES_PADRAO, type Limites } from './shared/limites.js';

type Opcoes = { producao?: boolean; trustProxy?: number; limites?: Partial<Limites> };

export function criarApp(banco: Banco, { producao = false, trustProxy = 0, limites }: Opcoes = {}) {
  const app = express();
  const limitar = criarLimitadores({ ...LIMITES_PADRAO, ...limites });

  app.set('trust proxy', trustProxy);
  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/saude', async (_req, res) => {
    await banco.query('SELECT 1');
    res.json({ ok: true });
  });
  app.use('/api/auth', rotasAuth(banco, limitar, producao));
  app.use('/api/codigos', rotasCodigos(banco, limitar));

  app.use(() => {
    throw new ErroHttp(404, 'Não encontrado.');
  });
  app.use(tratarErros);
  return app;
}
