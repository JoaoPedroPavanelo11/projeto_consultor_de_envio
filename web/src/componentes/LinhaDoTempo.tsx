import { useEffect, useRef } from 'react';
import type { Trecho, Viagem } from '../api';
import { agrupar } from '../mapa/aoVivo';
import { quando } from '../quando';
import { pais } from './EscolherCidade';

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

type Props = {
  viagem: Viagem;
  indice: number;
  entregue: boolean;
  /** Quantos eventos do trecho atual já aconteceram. */
  acontecidos: number;
  /** Qual lugar do trecho atual o pacote está passando. */
  passando: number;
  irPara: (segundos: number) => void;
};

/** Todas as etapas; a atual aparece aberta, com os eventos e os lugares do caminho. */
export function LinhaDoTempo({ viagem, indice, entregue, acontecidos, passando, irPara }: Props) {
  const lista = useRef<HTMLOListElement>(null);
  // Na lista longa, mantém o trecho atual à vista, sem rolar a página inteira.
  useEffect(() => {
    const caixa = lista.current, item = caixa?.children[indice] as HTMLElement | undefined;
    if (caixa && item) caixa.scrollTop = item.offsetTop - 12;
  }, [indice]);

  return (
    <ol ref={lista} className="relative -mr-3 -ml-2 min-h-0 pt-3 pr-3 pl-2 lg:min-h-36 lg:flex-1 lg:overflow-y-auto" aria-label="Etapas da viagem">
      {viagem.trechos.map((t, i) => {
        const estado = i < indice || (entregue && i <= indice) ? 'feito' : i === indice ? 'agora' : 'depois';
        const aberto = i === indice;
        return (
          <li key={i} aria-current={estado === 'agora' ? 'step' : undefined} className={`relative border-l-3 pb-4 pl-5 last:border-transparent last:pb-1 ${estado === 'feito' ? 'border-carimbo' : 'border-tinta/25'}`}>
            <span className={`absolute top-1 -left-[9px] size-[15px] rounded-full border-3 ${estado === 'depois' ? 'border-tinta/40 bg-folha' : estado === 'agora' ? 'border-carimbo bg-folha' : 'border-carimbo bg-carimbo'}`} />
            <button className="block w-full cursor-pointer text-left" onClick={() => irPara(t.inicio + 0.01)}>
              <span className="flex justify-between gap-3">
                <span className={aberto ? 'font-bold' : 'font-semibold'}>{t.titulo}</span>
                <span className="shrink-0 text-sm tabular-nums">{quando(viagem, t.horasAntes, t.eventos[0]!.fuso)}</span>
              </span>
              <span className="block text-sm">{t.lugar}{t.km >= 1 && `, ${numero.format(t.km)} km`}</span>
            </button>
            {aberto && <Detalhes viagem={viagem} trecho={t} acontecidos={entregue ? t.eventos.length : acontecidos} passando={entregue ? Infinity : passando} />}
          </li>
        );
      })}
    </ol>
  );
}

function Detalhes({ viagem, trecho, acontecidos, passando }: { viagem: Viagem; trecho: Trecho; acontecidos: number; passando: number }) {
  const grupos = agrupar(trecho.passagens);
  return (
    <div className="mt-2 text-sm">
      <ul className="grid gap-1">
        {trecho.eventos.map((e, i) => (
          <li key={i} className={`flex justify-between gap-3 ${i < acontecidos ? '' : 'opacity-55'}`}>
            <span>{e.titulo}</span>
            <span className="shrink-0 tabular-nums">{quando(viagem, e.horas, e.fuso)}</span>
          </li>
        ))}
      </ul>
      {grupos.length > 0 && (
        <dl className="mt-2 grid gap-1.5 border-t border-tinta/30 pt-2">
          {grupos.map((g, i) => (
            <div key={i}>
              <dt className="font-semibold">{g.pais ? [...new Set([g.estado, pais(g.pais)])].filter(Boolean).join(', ') : 'No mar'}</dt>
              <dd>
                {g.lugares.map((l, j) => {
                  // O lugar vale até o próximo da lista inteira, que pode estar em outro estado.
                  const proximo = g.lugares[j + 1]?.ordem ?? grupos[i + 1]?.lugares[0]!.ordem ?? Infinity;
                  const aqui = l.ordem <= passando && passando < proximo;
                  return (
                    <span key={l.ordem} className={aqui ? 'inline-block rounded-[2px] bg-tinta px-1 font-semibold text-folha' : l.ordem > passando ? 'opacity-55' : ''}>
                      {l.nome}{j < g.lugares.length - 1 && !aqui && ','}
                    </span>
                  );
                }).flatMap((el, j) => (j ? [' ', el] : [el]))}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
