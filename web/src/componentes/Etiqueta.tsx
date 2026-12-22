import type { ReactNode } from 'react';

const PAPEIS = ['rosa', 'verde', 'pardo', 'laranja'] as const;
/** O gelo é só dos formulários: no mapa, ele se confundiria com a terra. */
export type Papel = (typeof PAPEIS)[number] | 'gelo';

/** Sempre a mesma cor para o mesmo código. */
export function papelDo(codigo: string): Papel {
  let soma = 0;
  for (const letra of codigo) soma = (soma * 31 + letra.charCodeAt(0)) >>> 0;
  return PAPEIS[soma % PAPEIS.length]!;
}

/** O valor da cor, para o canvas do mapa, que não entende variáveis do CSS. */
export const corDoPapel = (papel: Papel) => getComputedStyle(document.documentElement).getPropertyValue(`--papel-${papel}`).trim();

export const Etiqueta = ({ papel = 'gelo', className = '', children }: { papel?: Papel; className?: string; children: ReactNode }) => (
  <div className={`sombra-da-etiqueta ${className}`}>
    <div className="etiqueta" style={{ '--papel': `var(--papel-${papel})` } as React.CSSProperties}>{children}</div>
  </div>
);

/** Três linhas de quatro. Para quem usa leitor de tela, um texto só. */
export const CodigoGigante = ({ codigo }: { codigo: string }) => (
  <p className="codigo-gigante">
    <span className="sr-only">{codigo}</span>
    {[0, 4, 8].map((i) => (
      <span key={i} aria-hidden="true">{[...codigo.slice(i, i + 4)].map((letra, j) => <span key={j}>{letra}</span>)}</span>
    ))}
  </p>
);
