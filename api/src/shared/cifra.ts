import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const IV = 12, SELO = 16;

/**
 * AES-256-GCM. O "dono" entra no selo: um segredo copiado para a linha de outro
 * usuário no banco não decifra.
 */
export function cifrar(chave: Buffer, dados: Buffer, dono: string): Buffer {
  const iv = randomBytes(IV);
  const cifra = createCipheriv('aes-256-gcm', chave, iv, { authTagLength: SELO }).setAAD(Buffer.from(dono));
  const corpo = Buffer.concat([cifra.update(dados), cifra.final()]);
  return Buffer.concat([iv, cifra.getAuthTag(), corpo]);
}

export function decifrar(chave: Buffer, pacote: Buffer, dono: string): Buffer {
  const cifra = createDecipheriv('aes-256-gcm', chave, pacote.subarray(0, IV), { authTagLength: SELO })
    .setAAD(Buffer.from(dono))
    .setAuthTag(pacote.subarray(IV, IV + SELO));
  return Buffer.concat([cifra.update(pacote.subarray(IV + SELO)), cifra.final()]);
}
