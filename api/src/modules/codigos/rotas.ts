import { Router } from 'express';
import type { Banco } from '../../shared/banco.js';
import type { Limitadores } from '../../shared/limites.js';
import { exigirLogin } from '../auth/rotas.js';
import * as servico from './servico.js';

export function rotasCodigos(banco: Banco, limitar: Limitadores) {
  const rotas = Router();
  rotas.use(exigirLogin(banco));

  rotas.post('/', limitar.codigos, async (_req, res) => {
    res.status(201).json(await servico.gerar(banco, res.locals.usuario.id));
  });

  rotas.get('/', async (_req, res) => {
    res.json({ codigos: await servico.listar(banco, res.locals.usuario.id) });
  });

  return rotas;
}
