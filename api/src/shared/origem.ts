import type { RequestHandler } from 'express';
import { ErroHttp } from './erros.js';
import { registrarPedido } from './registro.js';

const SO_LEITURA = new Set(['GET', 'HEAD', 'OPTIONS']);

function mesmaOrigem(site: string | undefined, origem: string | undefined, host: string | undefined): boolean {
  if (site) return site === 'same-origin';
  // Navegadores antigos não mandam Sec-Fetch-Site: compara o Origin com o Host.
  if (!origem || !host || !URL.canParse(origem)) return false;
  return new URL(origem).host === host;
}

/** Barra CSRF: só o próprio site pode fazer pedidos que alteram dados. */
export const exigirMesmaOrigem: RequestHandler = (req, res, next) => {
  if (SO_LEITURA.has(req.method) || mesmaOrigem(req.get('Sec-Fetch-Site'), req.get('Origin'), req.host)) return next();
  registrarPedido('WARNING', 'origem_recusada', req, res);
  throw new ErroHttp(403, 'Pedido recusado: ele não veio deste site.');
};
