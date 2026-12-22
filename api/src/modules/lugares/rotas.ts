import { Router } from 'express';
import { z } from 'zod';
import type { Banco } from '../../shared/banco.js';
import * as servico from './servico.js';

export const siglaDoPais = z.string().regex(/^[A-Z]{2}$/, 'País inválido.');
const busca = z.object({
  pais: siglaDoPais,
  estado: z.string().max(10).optional(),
  texto: z.string().max(60, 'Digite um nome mais curto.').default(''),
});

export function rotasLugares(banco: Banco) {
  const rotas = Router();

  rotas.get('/paises', async (_req, res) => {
    res.json({ paises: await servico.paises(banco) });
  });

  rotas.get('/paises/:pais/estados', async (req, res) => {
    res.json({ estados: await servico.estados(banco, siglaDoPais.parse(req.params.pais)) });
  });

  // POST porque a cidade pode ser a de quem usa o app: no corpo, ela não aparece em registros de acesso.
  rotas.post('/cidades', async (req, res) => {
    res.json({ cidades: await servico.buscar(banco, busca.parse(req.body)) });
  });

  return rotas;
}
