import type { ReactNode } from 'react';

export const Cabecalho = ({ children }: { children?: ReactNode }) => (
  <header className="flex items-center justify-between gap-4 py-5">
    <p className="font-semibold text-carimbo">Rota do Carteiro</p>
    <div className="flex min-w-0 items-center gap-4">{children}</div>
  </header>
);

export const Link = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" className="min-h-11 shrink-0 cursor-pointer underline underline-offset-4" onClick={onClick}>{children}</button>
);
