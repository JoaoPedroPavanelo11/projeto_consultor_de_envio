import { randomInt } from 'node:crypto';
import { emTransacao, type Banco } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import * as repo from './repositorio.js';

// 32 caracteres, sem os que confundem na leitura: 0/O e 1/I.
export const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TAMANHO = 12;
export const MAX_POR_USUARIO = 100;
const MAX_TENTATIVAS = 5;

export const sortearCodigo = () =>
  Array.from({ length: TAMANHO }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');

/** Quem decide se o código é inédito é o banco; se repetir, sorteia outro. */
export function gerar(banco: Banco, usuarioId: string, sortear = sortearCodigo): Promise<repo.Codigo> {
  return emTransacao(banco, async (tx) => {
    if ((await repo.contarComTrava(tx, usuarioId)) >= MAX_POR_USUARIO)
      throw new ErroHttp(409, `Você chegou ao limite de ${MAX_POR_USUARIO} códigos.`);
    for (let i = 0; i < MAX_TENTATIVAS; i++) {
      const novo = await repo.inserir(tx, sortear(), usuarioId);
      if (novo) return novo;
    }
    throw new Error(`Nenhum código inédito em ${MAX_TENTATIVAS} tentativas.`);
  });
}

export const listar = repo.listar;
