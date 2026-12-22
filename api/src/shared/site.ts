import compression from 'compression';
import express, { Router } from 'express';
import helmet from 'helmet';

/** Em produção, o mesmo app entrega o site já compilado: uma origem só, sem CORS. */
export function servirSite(pasta: string) {
  const site = Router();
  const cabecalhos = helmet({
    referrerPolicy: { policy: 'no-referrer' },
    // Só arquivos do próprio site. Um script injetado na página não roda nem envia dados para fora.
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  });
  site.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next('router');
    res.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=()');
    cabecalhos(req, res, next);
  });
  // Só nos arquivos do site, que são públicos. Comprimir respostas da API ajudaria a adivinhar segredos (ataque BREACH).
  site.use(compression());
  // Os arquivos de assets/ têm o hash do conteúdo no nome: nunca mudam.
  site.use('/assets', express.static(`${pasta}/assets`, { immutable: true, maxAge: '1y', index: false }));
  site.use(express.static(pasta, { setHeaders: (res) => void res.set('Cache-Control', 'no-cache') }));
  return site;
}
