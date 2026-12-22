import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Parâmetros recomendados pela OWASP para scrypt (32 MB por cálculo).
const N = 2 ** 15, R = 8, P = 3, TAMANHO = 32;

function derivar(senha: string, sal: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(senha.normalize('NFKC'), sal, TAMANHO, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 }, (erro, chave) =>
      erro ? reject(erro) : resolve(chave));
  });
}

export async function gerarHash(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString('base64')}.${(await derivar(senha, sal)).toString('base64')}`;
}

const HASH_FALSO = `${Buffer.alloc(16).toString('base64')}.${Buffer.alloc(TAMANHO).toString('base64')}`;

/**
 * Sem hash (e-mail inexistente) o cálculo é feito do mesmo jeito, para o tempo
 * de resposta não revelar quais e-mails têm conta.
 */
export async function conferirSenha(senha: string, hash: string | null): Promise<boolean> {
  const [sal = '', chave = ''] = (hash ?? HASH_FALSO).split('.');
  const calculada = await derivar(senha, Buffer.from(sal, 'base64'));
  return timingSafeEqual(calculada, Buffer.from(chave, 'base64')) && hash !== null;
}
