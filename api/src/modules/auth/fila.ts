import { ErroHttp } from '../../shared/erros.js';

// Cada cálculo de senha ocupa 32 MB e uma das 4 threads do Node por ~0,3 s.
const SIMULTANEOS = 3;
const MAX_ESPERANDO = 30;

let ocupadas = 0;
const esperando: (() => void)[] = [];

/**
 * Limita quantos cálculos de senha rodam ao mesmo tempo. Acima da fila, recusa
 * na hora: uma enxurrada de logins não derruba o resto do app.
 */
export async function comVaga<T>(fn: () => Promise<T>): Promise<T> {
  if (ocupadas >= SIMULTANEOS) {
    if (esperando.length >= MAX_ESPERANDO) throw new ErroHttp(503, 'Muitos acessos agora. Tente de novo em instantes.', 5);
    // Quem sai passa a vaga direto para o próximo da fila.
    await new Promise<void>((liberar) => esperando.push(liberar));
  } else {
    ocupadas++;
  }
  try {
    return await fn();
  } finally {
    const proximo = esperando.shift();
    if (proximo) proximo();
    else ocupadas--;
  }
}
