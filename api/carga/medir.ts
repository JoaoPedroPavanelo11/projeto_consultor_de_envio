// Teste de carga: npm run carga -w api
// Compara o app sem Redis e com Redis. Precisa do Postgres e do Redis do docker compose.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import autocannon from 'autocannon';

const CONEXOES = 50;
const SEGUNDOS = Number(process.env.SEGUNDOS ?? 6);
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://rastreio:rastreio@localhost:5432/rastreio';

async function abrirCopia(env: Record<string, string>) {
  const processo = fork(fileURLToPath(new URL('servidor.ts', import.meta.url)), {
    env: { ...process.env, REDIS_URL: '', DATABASE_URL, NODE_ENV: 'test', ...env },
  });
  const porta = await new Promise<number>((resolver, falhar) => {
    processo.once('message', (m) => resolver(m as number));
    processo.once('exit', () => falhar(new Error('A cópia do app não subiu.')));
  });
  return { url: `http://127.0.0.1:${porta}`, fechar: () => processo.kill() };
}

async function medir(nome: string, env: Record<string, string>) {
  const { url, fechar } = await abrirCopia(env);
  try {
    const cabecalhos: Record<string, string> = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
    const chamar = async (caminho: string, corpo?: object) => {
      const res = await fetch(url + caminho, { method: 'POST', headers: cabecalhos, body: JSON.stringify(corpo ?? {}) });
      if (!res.ok) throw new Error(`${caminho}: ${res.status}`);
      return res;
    };
    cabecalhos.cookie = (await chamar('/api/auth/visitante')).headers.getSetCookie()[0]!.split(';')[0]!;
    const { codigo } = (await (await chamar('/api/codigos')).json()) as { codigo: string };
    const { cidades } = (await (await chamar('/api/lugares/cidades', { pais: 'FR' })).json()) as { cidades: { id: number }[] };

    const rotas = {
      'listar códigos': { method: 'GET', path: '/api/codigos' },
      'buscar cidade': { method: 'POST', path: '/api/lugares/cidades', body: JSON.stringify({ pais: 'FR', texto: 'sa' }) },
      'calcular viagem': { method: 'POST', path: '/api/viagens', body: JSON.stringify({ codigo, origem: cidades[0]!.id, destino: { lat: -22.31, lon: -49.06 } }) },
    } as const;
    for (const [rota, pedido] of Object.entries(rotas)) {
      const { requests, latency, non2xx, errors } = await autocannon({ url, connections: CONEXOES, duration: SEGUNDOS, headers: cabecalhos, requests: [pedido] });
      console.log(`| ${nome} | ${rota} | ${Math.round(requests.average)} | ${latency.p50} ms | ${latency.p99} ms | ${non2xx + errors} |`);
    }
  } finally {
    fechar();
  }
}

console.log(`${CONEXOES} conexões simultâneas, ${SEGUNDOS} s por rota\n`);
console.log('| Cópia do app | Rota | Pedidos/s | Mediana | p99 | Falhas |\n|---|---|--:|--:|--:|--:|');
await medir('sem Redis', {});
await medir('com Redis', { REDIS_URL });
