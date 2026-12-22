import { MemoryStore, type Options, type Store } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import type { Redis } from './redis.js';

/**
 * Conta no Redis, para o limite ser um só em todas as cópias do app. Se ele
 * falhar, conta na memória desta cópia: o limite fica mais folgado, mas nunca some.
 */
export function contagemCompartilhada(redis: Redis, prefixo: string): Store {
  const local = new MemoryStore();
  const remota = new RedisStore({ prefix: prefixo, sendCommand: (...comando: string[]) => redis.sendCommand(comando) });

  async function tentar<T>(naRemota: () => Promise<T>, naLocal: () => Promise<T>): Promise<T> {
    if (!redis.isReady) return naLocal();
    try {
      return await naRemota();
    } catch {
      return naLocal();
    }
  }
  return {
    prefix: prefixo,
    init(opcoes: Options) {
      local.init(opcoes);
      // Guarda o tamanho da janela. Se o Redis ainda não conectou, os scripts são enviados no primeiro uso.
      remota.init(opcoes).catch(() => {});
    },
    increment: (chave) => tentar(() => remota.increment(chave), () => local.increment(chave)),
    decrement: (chave) => tentar(() => remota.decrement(chave), () => local.decrement(chave)),
    resetKey: (chave) => tentar(() => remota.resetKey(chave), () => local.resetKey(chave)),
    shutdown: () => local.shutdown(),
  };
}
