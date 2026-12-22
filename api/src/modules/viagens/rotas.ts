import { Router } from 'express';
import { z } from 'zod';
import type { Banco } from '../../shared/banco.js';
import type { Limitadores } from '../../shared/limites.js';
import * as servico from './servico.js';

const idDaCidade = z.number('Escolha a cidade na lista.').int().positive().max(2_147_483_647);
const pedido = z.object({
  // As pessoas colam com espaços, traços ou em minúsculas.
  codigo: z
    .string('Informe o código.')
    .max(40, 'Código não encontrado.')
    .transform((v) => v.replace(/[\s-]/g, '').toUpperCase()),
  origem: idDaCidade,
  destino: z.union([
    z.strictObject({ cidade: idDaCidade }),
    z.strictObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
  ], 'Informe a sua localização.'),
});

export function rotasViagens(banco: Banco, limitar: Limitadores) {
  const rotas = Router();

  // POST, embora só calcule: código e localização vão no corpo, e não no endereço, que fica em registros.
  rotas.post('/', limitar.viagens, async (req, res) => {
    res.json(await servico.localizar(banco, res.locals.usuario.id, pedido.parse(req.body)));
  });

  return rotas;
}
