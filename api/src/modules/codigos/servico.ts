import { randomInt } from 'node:crypto';
import type { Executor } from '../../shared/banco.js';
import * as repo from './repositorio.js';

// 32 caracteres, sem os que confundem na leitura: 0/O e 1/I.
export const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TAMANHO = 12;
const MAX_TENTATIVAS = 5;

export const sortearCodigo = () =>
  Array.from({ length: TAMANHO }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');

/** Quem decide se o código é inédito é o banco; se repetir, sorteia outro. */
export async function gerar(db: Executor, usuarioId: string, sortear = sortearCodigo): Promise<repo.Codigo> {
  for (let i = 0; i < MAX_TENTATIVAS; i++) {
    const novo = await repo.inserir(db, sortear(), usuarioId);
    if (novo) return novo;
  }
  throw new Error(`Nenhum código inédito em ${MAX_TENTATIVAS} tentativas.`);
}

export const listar = repo.listar;
