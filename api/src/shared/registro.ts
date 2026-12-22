import type { Request, Response } from 'express';

type Nivel = 'INFO' | 'WARNING' | 'ERROR';

/**
 * Uma linha de JSON por evento, formato que o Google Cloud Logging entende.
 * O JSON.stringify escapa quebras de linha, então ninguém forja uma entrada.
 * Nunca registrar: senha, token, cookie, e-mail, código ou localização.
 */
export function registrar(nivel: Nivel, evento: string, dados: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'test' && !registrar.emTeste) return;
  const linha = JSON.stringify({ severity: nivel, evento, em: new Date().toISOString(), ...dados });
  (registrar.emTeste ?? console.log)(linha);
}
/** Os testes ligam isto para conferir o que foi registrado. */
registrar.emTeste = undefined as ((linha: string) => void) | undefined;

/** Evento ligado a um pedido: quem fez, de onde e em qual rota. */
export function registrarPedido(nivel: Nivel, evento: string, req: Request, res: Response, dados: Record<string, unknown> = {}) {
  registrar(nivel, evento, {
    pedido: res.locals.pedido,
    metodo: req.method,
    rota: req.originalUrl.split('?')[0]!.slice(0, 200),
    ip: req.ip,
    usuario: res.locals.usuario?.id,
    ...dados,
  });
}
