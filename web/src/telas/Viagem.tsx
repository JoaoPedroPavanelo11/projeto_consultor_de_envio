import { useCallback, useEffect, useRef, useState } from 'react';
import type { Viagem as DadosDaViagem } from '../api';
import { Link, Marca } from '../componentes/Cabecalho';
import { corDoPapel, Etiqueta, papelDo } from '../componentes/Etiqueta';
import { indiceDoTrecho, kmRestantes, seguir, visaoGeral } from '../mapa/camera';
import { Mapa } from '../mapa/Mapa';

const VELOCIDADES = [0.5, 1, 2] as const;
const PAINEL = 400;
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** "3 h", "2 dias", "2 dias e 5 h" */
function duracao(horas: number): string {
  const total = Math.max(1, Math.round(horas));
  const [dias, resto] = [Math.floor(total / 24), total % 24];
  const emDias = dias && `${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  return [emDias, resto && `${resto} h`].filter(Boolean).join(' e ');
}

/** No computador, o mapa ocupa a tela e fica centralizado no espaço que a etiqueta deixa livre. */
const areaLivre = (largura: number, altura: number) =>
  largura >= 1024 ? { x: PAINEL, y: 0, largura: largura - PAINEL, altura } : { x: 0, y: 0, largura, altura: altura - 24 };

export function Viagem({ viagem, aoVoltar, aoRepetir }: { viagem: DadosDaViagem; aoVoltar: () => void; aoRepetir: () => void }) {
  const { trechos, origem, destino, codigo } = viagem;
  const papel = papelDo(codigo);
  const [semMovimento] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [cor] = useState(() => corDoPapel(papel));

  // Quem pediu menos movimento começa com a viagem pronta e a rota inteira na tela.
  const tempo = useRef(semMovimento ? viagem.duracao : 0);
  const [tocando, setTocando] = useState(!semMovimento);
  const [velocidade, setVelocidade] = useState<(typeof VELOCIDADES)[number]>(1);
  const [seguindo, setSeguindo] = useState(!semMovimento);
  const [indice, setIndice] = useState(() => indiceDoTrecho(trechos, tempo.current));
  const [entregue, setEntregue] = useState(semMovimento);
  const barra = useRef<HTMLInputElement>(null);
  const falta = useRef<HTMLSpanElement>(null);
  const lista = useRef<HTMLOListElement>(null);

  const mostrar = useCallback(() => {
    const t = tempo.current;
    if (barra.current) barra.current.value = String(t);
    const chegou = t >= viagem.duracao;
    if (falta.current) falta.current.textContent = chegou ? `${numero.format(viagem.km)} km percorridos` : `Faltam ${numero.format(kmRestantes(viagem, t))} km`;
    setIndice(indiceDoTrecho(trechos, t));
    setEntregue(chegou);
  }, [trechos, viagem]);
  useEffect(mostrar, [mostrar]);

  const avancar = useCallback(
    (segundos: number) => {
      if (!tocando) return;
      tempo.current = Math.min(viagem.duracao, tempo.current + segundos * velocidade);
      mostrar();
      if (tempo.current >= viagem.duracao) setTocando(false);
    },
    [tocando, velocidade, viagem.duracao, mostrar],
  );
  const quadro = useCallback((t: number) => (seguindo ? seguir(viagem, t) : visaoGeral(viagem)), [seguindo, viagem]);

  function irPara(t: number) {
    tempo.current = t;
    mostrar();
  }

  // Na lista longa, mantém o trecho atual à vista, sem rolar a página inteira.
  useEffect(() => {
    const caixa = lista.current, item = caixa?.children[indice] as HTMLElement | undefined;
    if (caixa && item) caixa.scrollTop = item.offsetTop - caixa.clientHeight / 3;
  }, [indice]);

  const agora = trechos[indice]!;
  const titulo = entregue ? 'Entregue' : agora.titulo;
  const onde = entregue ? `${destino.cidade.nome}, em ${duracao(viagem.horas)}` : agora.lugar;

  return (
    <div className="lg:h-svh">
      <Mapa
        className="sticky top-0 h-[46svh] lg:fixed lg:inset-0 lg:h-auto"
        viagem={viagem} tempo={tempo} quadro={quadro} cor={cor} area={areaLivre} detalhe aoAvancar={avancar} andando={tocando}
        descricao={`Mapa da rota de ${origem.nome} até ${destino.cidade.nome}. As etapas estão na lista.`}
      />
      <main className="relative z-10 -mt-6 px-4 pb-8 lg:mt-0 lg:flex lg:h-full lg:w-[400px] lg:flex-col lg:p-5">
        <Etiqueta papel={papel} className="mx-auto max-w-lg lg:flex lg:min-h-0 lg:w-full lg:flex-col [&>.etiqueta]:lg:flex [&>.etiqueta]:lg:min-h-0 [&>.etiqueta]:lg:flex-col">
          <h1 className="font-semibold">De {origem.nome} para {destino.cidade.nome}</h1>
          <p className="text-sm">Código {codigo}</p>

          <div className="mt-3 min-h-[7.25rem]" aria-live="polite">
            {entregue ? <p className="carimbo mt-2 mb-3 text-5xl">{titulo}</p> : <p className="titulo text-[2.75rem]">{titulo}</p>}
            <p className="mt-1">{onde}</p>
          </div>

          <input
            ref={barra} type="range" min={0} max={viagem.duracao} step={0.1} defaultValue={tempo.current}
            className="mt-2 h-11 w-full cursor-pointer" aria-label="Momento da viagem" aria-valuetext={`${titulo}, ${onde}`}
            onChange={(e) => irPara(Number(e.target.value))}
          />
          <p className="flex justify-between gap-4 text-sm">
            <span ref={falta} className="tabular-nums" />
            <span>{duracao(viagem.horas)} de viagem</span>
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="botao-principal min-w-28" onClick={() => { if (entregue) irPara(0); setTocando(!tocando); if (entregue) setSeguindo(!semMovimento); }}>
              {tocando ? 'Pausar' : entregue ? 'Ver de novo' : 'Continuar'}
            </button>
            <fieldset className="flex rounded-[3px] border-2 border-tinta">
              <legend className="sr-only">Velocidade</legend>
              {VELOCIDADES.map((v) => (
                <label key={v} className="flex min-h-10 min-w-12 cursor-pointer items-center justify-center font-semibold has-checked:bg-tinta has-checked:text-folha has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-carimbo">
                  <input type="radio" name="velocidade" className="sr-only" checked={velocidade === v} onChange={() => setVelocidade(v)} />
                  {String(v).replace('.', ',')}x
                </label>
              ))}
            </fieldset>
          </div>
          <div className="mt-1"><Link onClick={() => setSeguindo(!seguindo)}>{seguindo ? 'Ver a rota inteira' : 'Seguir o carteiro'}</Link></div>

          <div className="picote mt-3" />
          <ol ref={lista} className="relative -mr-3 -ml-2 min-h-0 pt-3 pr-3 pl-2 lg:flex-1 lg:overflow-y-auto" aria-label="Etapas da viagem">
            {trechos.map((t, i) => {
              const estado = i < indice || entregue ? 'feito' : i === indice ? 'agora' : 'depois';
              return (
                <li key={i} aria-current={estado === 'agora' ? 'step' : undefined} className={`relative border-l-3 pb-4 pl-5 last:border-transparent last:pb-1 ${estado === 'feito' ? 'border-carimbo' : 'border-tinta/25'}`}>
                  <span className={`absolute top-1 -left-[9px] size-[15px] rounded-full border-3 ${estado === 'depois' ? 'border-tinta/40 bg-folha' : estado === 'agora' ? 'border-carimbo bg-folha' : 'border-carimbo bg-carimbo'}`} />
                  <button className="block w-full cursor-pointer text-left" onClick={() => irPara(t.inicio + 0.01)}>
                    <span className="flex justify-between gap-3">
                      <span className={estado === 'agora' ? 'font-bold' : 'font-semibold'}>{t.titulo}</span>
                      <span className="shrink-0 text-sm tabular-nums">{i === 0 ? 'Início' : `após ${duracao(t.horasAntes)}`}</span>
                    </span>
                    <span className="block text-sm">{t.lugar}{t.km >= 1 && `, ${numero.format(t.km)} km`}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="picote" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4">
            <Link onClick={aoRepetir}>Mudar a origem</Link>
            <Link onClick={aoVoltar}>Meus códigos</Link>
          </div>
        </Etiqueta>
        <footer className="mx-auto mt-6 flex max-w-lg flex-wrap items-baseline justify-between gap-x-4 text-sm lg:hidden">
          <Marca />
          <Creditos />
        </footer>
      </main>
      <p className="fixed right-3 bottom-2 hidden rounded-[3px] bg-folha/85 px-2 text-xs lg:block"><Creditos /></p>
    </div>
  );
}

const Creditos = () => (
  <span>
    Simulação. Mapa: Natural Earth. Cidades:{' '}
    <a className="underline" href="https://www.geonames.org" target="_blank" rel="noreferrer">GeoNames</a> (CC BY 4.0)
  </span>
);
