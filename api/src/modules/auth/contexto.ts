import { createHash, randomBytes } from 'node:crypto';
import type { Banco } from '../../shared/banco.js';
import type { Correio } from '../../shared/correio.js';
import type { SenhaVazada } from './politica-de-senha.js';

/** O que as regras de contas precisam receber de fora. */
export type Contexto = {
  banco: Banco;
  correio: Correio;
  senhaVazada: SenhaVazada;
  chaveSegredos: Buffer;
  urlDoSite: string;
  emailsPorDia: number;
};

/** 256 bits aleatórios. O banco guarda só o hash, tanto da sessão quanto dos links. */
export const novoToken = () => randomBytes(32).toString('base64url');
export const hashDoToken = (token: string) => createHash('sha256').update(token).digest();
