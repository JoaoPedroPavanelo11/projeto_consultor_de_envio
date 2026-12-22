import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class ErroHttp extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

export const tratarErros: ErrorRequestHandler = (erro, _req, res, next) => {
  if (res.headersSent) return next(erro);
  if (erro instanceof ErroHttp) {
    res.status(erro.status).json({ erro: erro.message });
  } else if (erro instanceof ZodError) {
    res.status(400).json({ erro: erro.issues[0]?.message ?? 'Dados inválidos.' });
  } else if (erro?.expose === true && erro.status >= 400 && erro.status < 500) {
    // Erros do próprio Express, como JSON malformado ou grande demais.
    res.status(erro.status).json({ erro: 'Requisição inválida.' });
  } else {
    console.error(erro);
    res.status(500).json({ erro: 'Algo deu errado. Tente de novo.' });
  }
};
