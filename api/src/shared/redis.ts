import { createClient } from 'redis';
import { registrar } from './registro.js';

export type Redis = ReturnType<typeof criarRedis>;

/** O app funciona sem Redis: aqui nada espera por ele nem derruba o processo. */
export function criarRedis(url: string) {
  const redis = createClient({
    url,
    // Sem conexão, o comando falha na hora em vez de entrar numa fila e segurar o pedido.
    disableOfflineQueue: true,
    commandOptions: { timeout: 300 },
    socket: { connectTimeout: 2_000, reconnectStrategy: (tentativas) => Math.min(tentativas * 200, 10_000) },
  });
  // Uma linha por queda, e não uma por tentativa de reconexão.
  let caiu = false;
  redis.on('error', (erro: Error) => {
    if (!caiu) registrar('ERROR', 'redis_indisponivel', { mensagem: erro.message });
    caiu = true;
  });
  redis.on('ready', () => {
    if (caiu) registrar('INFO', 'redis_voltou');
    caiu = false;
  });
  redis.connect().catch(() => {});
  return redis;
}
