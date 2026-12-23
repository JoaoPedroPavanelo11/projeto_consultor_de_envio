import { Router } from 'express';
import { z } from 'zod';
import { ErroHttp } from '../../shared/erros.js';
import type { Limitadores } from '../../shared/limites.js';
import type { BuscarQuadro } from './quadros.js';

const ZOOM_MAXIMO = 14;
const numero = z.number().int().min(0);
const pedido = z
  .strictObject({ z: numero.max(ZOOM_MAXIMO), x: numero, y: numero })
  .refine((q) => q.x < 2 ** q.z && q.y < 2 ** q.z, 'Esse pedaço do mapa não existe.');

export function rotasMapa(buscarQuadro: BuscarQuadro, limitar: Limitadores) {
  const rotas = Router();

  // POST pelo mesmo motivo das viagens: o pedaço do mapa diz onde a pessoa está, e o endereço fica em registros.
  rotas.post('/quadros', limitar.quadros, async (req, res) => {
    const quadro = await buscarQuadro(pedido.parse(req.body));
    if (!quadro) throw new ErroHttp(503, 'O mapa de ruas não respondeu.');
    res.set({ 'Content-Type': 'application/vnd.mapbox-vector-tile', 'Content-Encoding': 'gzip' }).end(quadro);
  });

  return rotas;
}
