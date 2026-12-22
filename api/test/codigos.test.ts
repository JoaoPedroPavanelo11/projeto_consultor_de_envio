import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { criarApp } from '../src/app.js';
import { ALFABETO, gerar, sortearCodigo } from '../src/modules/codigos/servico.js';
import type { Banco } from '../src/shared/banco.js';
import { appDeTeste, limpar, novoVisitante, prepararBanco } from './apoio.js';

let banco: Banco;
let app: ReturnType<typeof criarApp>;

beforeAll(async () => {
  banco = await prepararBanco();
  app = appDeTeste(banco);
});
beforeEach(() => limpar(banco));
afterAll(() => banco.end());

describe('sorteio', () => {
  it('usa 12 caracteres e todo o alfabeto, sem 0, O, 1 e I', () => {
    const codigos = Array.from({ length: 2000 }, sortearCodigo);
    for (const codigo of codigos) expect(codigo).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    expect(new Set(codigos.join('')).size).toBe(ALFABETO.length);
  });
});

describe('códigos', () => {
  it('exige login', async () => {
    await request(app).post('/api/codigos').expect(401);
    await request(app).get('/api/codigos').expect(401);
  });

  it('gera e lista do mais novo para o mais antigo', async () => {
    const { agente } = await novoVisitante(app);
    const primeiro = await agente.post('/api/codigos').expect(201);
    const segundo = await agente.post('/api/codigos').expect(201);
    const { body } = await agente.get('/api/codigos').expect(200);
    expect(body.codigos).toEqual([segundo.body, primeiro.body]);
  });

  it('cada usuário vê só os seus', async () => {
    const ana = await novoVisitante(app);
    const bia = await novoVisitante(app);
    await ana.agente.post('/api/codigos').expect(201);
    const { body } = await bia.agente.get('/api/codigos');
    expect(body.codigos).toEqual([]);
  });

  it('sorteia outro quando o código já é de outro usuário', async () => {
    const ana = await novoVisitante(app);
    const bia = await novoVisitante(app);
    const repetido = 'AAAAAAAAAAAA', inedito = 'BBBBBBBBBBBB';
    await gerar(banco, ana.id, () => repetido);
    const sorteios = [repetido, repetido, inedito];
    expect((await gerar(banco, bia.id, () => sorteios.shift()!)).codigo).toBe(inedito);
    await expect(gerar(banco, bia.id, () => repetido)).rejects.toThrow(/inédito/);
  });

  it('não repete em pedidos simultâneos', async () => {
    const { agente } = await novoVisitante(app);
    const respostas = await Promise.all(Array.from({ length: 50 }, () => agente.post('/api/codigos')));
    expect(respostas.every((r) => r.status === 201)).toBe(true);
    expect(new Set(respostas.map((r) => r.body.codigo)).size).toBe(50);
  });

  it('limita a geração por usuário, sem afetar os outros', async () => {
    const restrito = appDeTeste(banco, { codigos: 1 });
    const ana = await novoVisitante(restrito);
    const bia = await novoVisitante(restrito);
    await ana.agente.post('/api/codigos').expect(201);
    await ana.agente.post('/api/codigos').expect(429);
    await bia.agente.post('/api/codigos').expect(201);
  });
});
