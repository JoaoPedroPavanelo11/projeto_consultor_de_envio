import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarRedis, type Redis } from '../src/shared/redis.js';
import type { Banco } from '../src/shared/banco.js';
import { registrar } from '../src/shared/registro.js';
import { appDeTeste, limpar, navegador, prepararBanco } from './apoio.js';

const URL_REDIS = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379';
let banco: Banco;
let redis: Redis;

// Cada teste usa um IP inventado: assim nada precisa ser apagado do Redis entre eles.
const ipNovo = () => `2001:db8:${randomUUID().replaceAll('-', '').slice(0, 12).match(/.{4}/g)!.join(':')}::1`;
const copia = (r: Redis | undefined, limite: number) => appDeTeste(banco, { redis: r, trustProxy: 1, limites: { geral: limite } });
const pedir = async (app: ReturnType<typeof copia>, ip: string) =>
  (await navegador(app).get('/api/saude').set('X-Forwarded-For', ip)).status;

beforeAll(async () => {
  banco = await prepararBanco();
  redis = criarRedis(URL_REDIS);
  await vi.waitFor(() => {
    if (!redis.isReady) throw new Error('Suba o Redis: docker compose up -d --wait');
  }, 3000);
});
beforeEach(() => limpar(banco));
afterAll(async () => {
  redis.destroy();
  await banco.end();
});

describe('limites com várias cópias do app', () => {
  it('sem Redis, cada cópia conta sozinha', async () => {
    const [a, b] = [copia(undefined, 2), copia(undefined, 2)];
    const ip = ipNovo();
    const status = [];
    for (const app of [a, b, a, b]) status.push(await pedir(app, ip));
    expect(status).toEqual([200, 200, 200, 200]);
  });

  it('com Redis, o limite é um só', async () => {
    const [a, b] = [copia(redis, 2), copia(redis, 2)];
    const ip = ipNovo();
    const status = [];
    for (const app of [a, b, a, b]) status.push(await pedir(app, ip));
    expect(status).toEqual([200, 200, 429, 429]);
    expect(await pedir(a, ipNovo())).toBe(200);
  });

  it('não perde a conta com pedidos simultâneos', async () => {
    const copias = [copia(redis, 10), copia(redis, 10), copia(redis, 10)];
    const ip = ipNovo();
    const status = await Promise.all(Array.from({ length: 30 }, (_, i) => pedir(copias[i % 3]!, ip)));
    expect(status.filter((s) => s === 200)).toHaveLength(10);
  });

  it('se o Redis cair, o app continua de pé e ainda limita', async () => {
    const avisos: string[] = [];
    registrar.emTeste = (linha) => avisos.push(linha);
    const semServidor = criarRedis('redis://localhost:1');
    try {
      const app = copia(semServidor, 2);
      const ip = ipNovo();
      const status = [];
      for (let i = 0; i < 3; i++) status.push(await pedir(app, ip));
      expect(status).toEqual([200, 200, 429]);
      await expect.poll(() => avisos.filter((a) => a.includes('redis_indisponivel')).length).toBe(1);
    } finally {
      registrar.emTeste = undefined;
      semServidor.destroy();
    }
  });
});
