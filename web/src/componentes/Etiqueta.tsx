import { useEffect, useState } from 'react';
import type { Codigo } from '../api';

const formatarData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function Etiqueta({ codigo, criadoEm }: Codigo) {
  const [copia, setCopia] = useState<'' | 'ok' | 'falhou'>('');

  useEffect(() => {
    if (!copia) return;
    const espera = setTimeout(() => setCopia(''), 2500);
    return () => clearTimeout(espera);
  }, [copia]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopia('ok');
    } catch {
      setCopia('falhou');
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg border border-linha bg-folha p-4 sm:px-6">
      <div>
        {/* Os grupos são só visuais: selecionar ou copiar traz os 12 caracteres juntos. */}
        <p className="font-mono text-xl font-medium select-all sm:text-2xl">
          <span>{codigo.slice(0, 4)}</span>
          <span className="mx-2">{codigo.slice(4, 8)}</span>
          <span>{codigo.slice(8)}</span>
        </p>
        <p className="mt-1 text-sm text-apagado">Gerado em {formatarData.format(new Date(criadoEm))}</p>
      </div>
      <button
        className="botao min-w-28 border border-tinta hover:bg-papel"
        aria-label={`Copiar código ${codigo}`}
        onClick={() => void copiar()}
      >
        {copia === 'ok' ? 'Copiado' : 'Copiar'}
      </button>
      <p className={copia === 'falhou' ? 'w-full text-sm text-carimbo' : 'sr-only'} role="status">
        {copia === 'ok' && 'Código copiado.'}
        {copia === 'falhou' && 'O navegador não deixou copiar. Selecione o código e copie manualmente.'}
      </p>
    </li>
  );
}
