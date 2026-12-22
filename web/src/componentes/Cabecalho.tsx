import type { ReactNode } from 'react';

export const Marca = () => <p className="titulo text-2xl">Rota do Carteiro</p>;

export const Cabecalho = ({ children }: { children?: ReactNode }) => (
  <header className="flex items-center justify-between gap-4 py-4">
    <Marca />
    <div className="flex min-w-0 items-center gap-5">{children}</div>
  </header>
);

export const Link = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" className="min-h-11 shrink-0 cursor-pointer font-medium underline decoration-2 underline-offset-4 hover:decoration-carimbo" onClick={onClick}>{children}</button>
);
