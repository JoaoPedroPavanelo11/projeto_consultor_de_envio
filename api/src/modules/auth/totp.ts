import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// RFC 6238 com os padrões que todos os aplicativos autenticadores aceitam.
const PASSO_S = 30;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const novoSegredo = () => randomBytes(20);

export function base32(dados: Buffer): string {
  const bits = [...dados].map((b) => b.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? []).map((g) => BASE32[parseInt(g.padEnd(5, '0'), 2)]).join('');
}

export function codigoDoPasso(segredo: Buffer, passo: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const mac = createHmac('sha1', segredo).update(contador).digest();
  const inicio = mac[19]! & 0xf;
  return String((mac.readUInt32BE(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const passoAtual = (agora = Date.now()) => Math.floor(agora / 1000 / PASSO_S);

/** Aceita um passo de diferença (30 s) para relógios desajustados. Devolve o passo que bateu. */
export function conferirTotp(segredo: Buffer, codigo: string, agora = Date.now()): number | null {
  const recebido = Buffer.from(codigo);
  let achado: number | null = null;
  for (const passo of [-1, 0, 1].map((d) => passoAtual(agora) + d)) {
    const esperado = Buffer.from(codigoDoPasso(segredo, passo));
    if (esperado.length === recebido.length && timingSafeEqual(esperado, recebido)) achado = passo;
  }
  return achado;
}

export const enderecoOtp = (segredo: Buffer, email: string) =>
  `otpauth://totp/${encodeURIComponent(`Rota do Carteiro:${email}`)}?secret=${base32(segredo)}&issuer=${encodeURIComponent('Rota do Carteiro')}`;
