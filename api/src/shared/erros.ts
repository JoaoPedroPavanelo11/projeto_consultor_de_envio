import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { registrarPedido } from './registro.js';

export class ErroHttp extends Error {
  constructor(readonly status: number, mensagem: string, readonly esperarSegundos?: number) {
    super(mensagem);
  }
}

/** Único lugar que transforma erro em resposta. Detalhes internos só vão para o registro. */
export const tratarErros: ErrorRequestHandler = (erro, req, res, next) => {
  if (res.headersSent) return next(erro);
  if (erro instanceof ErroHttp) {
    if (erro.esperarSegundos) res.set('Retry-After', String(erro.esperarSegundos));
    res.status(erro.status).json({ erro: erro.message });
  } else if (erro instanceof ZodError) {
    registrarPedido('INFO', 'validacao_falhou', req, res, { campos: erro.issues.map((i) => i.path.join('.')) });
    res.status(400).json({ erro: erro.issues[0]?.message ?? 'Dados inválidos.' });
  } else if (erro?.status >= 400 && erro.status < 500) {
    // Erros do próprio Express, como JSON malformado ou grande demais.
    registrarPedido('INFO', 'pedido_malformado', req, res, { tipo: erro.type });
    res.status(erro.status).json({ erro: 'Requisição inválida.' });
  } else {
    // Só campos escolhidos: o "detail" de um erro do Postgres pode trazer dados pessoais.
    registrarPedido('ERROR', 'erro_interno', req, res, { mensagem: erro?.message, codigo: erro?.code, pilha: erro?.stack });
    res.status(500).json({ erro: 'Algo deu errado. Tente de novo.' });
  }
};
