// Uma cópia do app para o teste de carga: igual à real, com os limites altos o bastante para não
// atrapalhar e sem os serviços de mapa de fora, que não são nossos para testar.
import { criarApp } from '../src/app.js';
import { criarBanco } from '../src/shared/banco.js';
import { criarRedis } from '../src/shared/redis.js';

const ILIMITADO = 1e9;
const banco = criarBanco(process.env.DATABASE_URL!, 10);
const redis = process.env.REDIS_URL ? criarRedis(process.env.REDIS_URL) : undefined;
const app = criarApp(
  { banco, correio: async () => {}, senhaVazada: async () => false, chaveSegredos: Buffer.alloc(32), urlDoSite: 'http://localhost', emailsPorDia: 1, buscarEstrada: async () => null, buscarQuadro: async () => null },
  { redis, limites: { geral: ILIMITADO, contasNovas: ILIMITADO, codigos: ILIMITADO, viagens: ILIMITADO, quadros: ILIMITADO } },
);
const servidor = app.listen(0, '127.0.0.1', () => process.send!((servidor.address() as { port: number }).port));
