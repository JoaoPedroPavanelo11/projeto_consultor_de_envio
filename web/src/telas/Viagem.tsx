import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Viagem as DadosDaViagem } from '../api';
import { Link, Marca } from '../componentes/Cabecalho';
import { corDoPapel, Etiqueta, papelDo } from '../componentes/Etiqueta';
import { LinhaDoTempo } from '../componentes/LinhaDoTempo';
import { chaveDaPlaca, Placa } from '../componentes/Placa';
import { aoVivo, contarLugares } from '../mapa/aoVivo';
import { kmRestantes, seguir, visaoGeral } from '../mapa/camera';
import { Mapa } from '../mapa/Mapa';
import { duracao, quando } from '../quando';

const VELOCIDADES = [0.5, 1, 2] as const;
const PAINEL = 400;
/** No celular, a placa cobre esta parte de cima do mapa. */
const PLACA = 80;
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const comDecimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const quantosKm = (km: number) => (km < 10 ? `Falta${km >= 2 ? 'm' : ''} ${comDecimal.format(km)} km` : `Faltam ${numero.format(km)} km`);

/** Um nome curto demais na tela não dá para ler: cada placa fica pelo menos este tempo. */
const PLACA_MS = 900;
/** Números que mudam 60 vezes por segundo viram um borrão. */
const NUMEROS_MS = 120;

/** No computador, o mapa ocupa a tela e fica centralizado no espaço que a etiqueta deixa livre. */
const areaLivre = (largura: number, altura: number) =>
  largura >= 1024 ? { x: PAINEL, y: 0, largura: largura - PAINEL, altura } : { x: 0, y: PLACA, largura, altura: altura - 24 - PLACA };

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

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
  const [agora, setAgora] = useState(() => aoVivo(viagem, tempo.current));
  const [acontecidos, setAcontecidos] = useState(0);
  const [entregue, setEntregue] = useState(semMovimento);
  const lugares = useMemo(() => contarLugares(viagem), [viagem]);
  const barra = useRef<HTMLInputElement>(null);
  const falta = useRef<HTMLSpanElement>(null);
  const [velocimetro, rotuloDoSegundo, segundo, relogio] = [useRef<HTMLElement>(null), useRef<HTMLElement>(null), useRef<HTMLElement>(null), useRef<HTMLElement>(null)];
  const visto = useRef({ placa: '', trecho: agora.trecho, trocou: 0, numeros: 0 });

  /** Só o que muda devagar passa pelo React; os números vão direto para a página. */
  const mostrar = useCallback((naHora = false) => {
    const t = tempo.current, chegou = t >= viagem.duracao, relogioDaTela = performance.now();
    if (barra.current) barra.current.value = String(t);
    const v = aoVivo(viagem, t);
    const antes = visto.current;
    if (naHora || chegou || relogioDaTela - antes.numeros > NUMEROS_MS) {
      antes.numeros = relogioDaTela;
      const escrever = (onde: RefObject<HTMLElement | null>, texto: string) => void (onde.current && (onde.current.textContent = texto));
      escrever(falta, chegou ? `${numero.format(viagem.km)} km percorridos` : quantosKm(kmRestantes(viagem, t)));
      escrever(velocimetro, v.kmh && !chegou ? `${numero.format(v.kmh)} km/h` : 'Parado');
      escrever(rotuloDoSegundo, v.altitude === undefined ? 'Tempo restante' : 'Altitude');
      escrever(segundo, v.altitude === undefined ? (chegou ? 'Entregue' : viagem.horas - v.horas < 1 ? 'Menos de 1 h' : duracao(viagem.horas - v.horas)) : `${numero.format(v.altitude)} m`);
      escrever(relogio, quando(viagem, v.horas, v.fuso));
    }
    const placa = chaveDaPlaca(v);
    if (placa !== antes.placa && (naHora || chegou || v.trecho !== antes.trecho || relogioDaTela - antes.trocou > PLACA_MS)) {
      visto.current = { ...antes, placa, trecho: v.trecho, trocou: relogioDaTela };
      setAgora(v);
    }
    setAcontecidos(v.trecho.eventos.filter((e) => e.horas <= v.horas + 1e-6).length);
    setEntregue(chegou);
  }, [viagem]);
  useEffect(() => mostrar(true), [mostrar]);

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
    mostrar(true);
  }

  const indice = trechos.indexOf(agora.trecho);
  const passando = agora.passagem ? agora.trecho.passagens.indexOf(agora.passagem) : -1;
  const titulo = entregue ? 'Entregue' : agora.trecho.titulo;
  const onde = entregue ? `${destino.cidade.nome}, em ${duracao(viagem.horas)}` : agora.trecho.lugar;

  return (
    <div className="lg:h-svh">
      <Mapa
        className="sticky top-0 h-[46svh] lg:fixed lg:inset-0 lg:h-auto"
        viagem={viagem} tempo={tempo} quadro={quadro} cor={cor} area={areaLivre} detalhe aoAvancar={avancar} andando={tocando}
        descricao={`Mapa da rota de ${origem.nome} até ${destino.cidade.nome}. As etapas estão na lista.`}
      >
        {!entregue && <Placa agora={agora} />}
      </Mapa>
      <main className="relative z-10 -mt-6 px-4 pb-8 lg:mt-0 lg:flex lg:h-full lg:w-[400px] lg:flex-col lg:p-5 baixa:p-3">
        <Etiqueta papel={papel} className="mx-auto max-w-lg lg:flex lg:min-h-0 lg:w-full lg:flex-col [&>.etiqueta]:lg:flex [&>.etiqueta]:lg:min-h-0 [&>.etiqueta]:lg:flex-col [&>.etiqueta]:lg:overflow-y-auto [&>.etiqueta>*]:lg:shrink-0 [&>.etiqueta]:baixa:pb-3 [&>.etiqueta]:baixa:[--furo:23px]">
          <h1 className="font-semibold">De {origem.nome} para {destino.cidade.nome}</h1>
          <p className="text-sm">Código {codigo}, {viagem.modalidade === 'economico' ? 'econômico' : 'expresso'}</p>

          <div className="mt-3 min-h-[5.25rem] baixa:mt-1 baixa:min-h-0" aria-live="polite">
            {entregue ? <p className="carimbo mt-2 mb-3 text-5xl baixa:mb-2 baixa:text-3xl">{titulo}</p> : <p className="titulo text-[2.75rem] baixa:text-4xl">{titulo}</p>}
            <p className="mt-1 baixa:mt-0">{onde}</p>
            {entregue && (
              <p className="text-sm">
                Passou por {contar(lugares.paises, 'país', 'países')}, {contar(lugares.estados, 'estado', 'estados')} e {contar(lugares.cidades, 'cidade', 'cidades')}.
              </p>
            )}
          </div>

          <dl className="painel">
            <div><dt>Velocidade</dt><dd ref={velocimetro} /></div>
            <div><dt ref={rotuloDoSegundo}>Tempo restante</dt><dd ref={segundo} /></div>
            <div><dt>Hora no local</dt><dd ref={relogio} /></div>
            <div><dt>{entregue ? 'Chegou' : 'Chegada prevista'}</dt><dd>{quando(viagem, viagem.horas, destino.cidade.fuso)}</dd></div>
          </dl>

          <input
            ref={barra} type="range" min={0} max={viagem.duracao} step={0.1} defaultValue={tempo.current}
            className="mt-2 h-11 w-full shrink-0 cursor-pointer baixa:mt-0 baixa:h-9" aria-label="Momento da viagem" aria-valuetext={`${titulo}, ${onde}`}
            onChange={(e) => irPara(Number(e.target.value))}
          />
          <p className="flex justify-between gap-4 text-sm">
            <span ref={falta} className="tabular-nums" />
            <span>{duracao(viagem.horas)} de viagem</span>
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2 baixa:mt-2">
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

          <div className="picote mt-3 baixa:mt-1" />
          <LinhaDoTempo viagem={viagem} indice={indice} entregue={entregue} acontecidos={acontecidos} passando={passando} irPara={irPara} />
          <div className="picote" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 baixa:mt-1">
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

const Fonte = ({ href, children }: { href: string; children: string }) => <a className="underline" href={href} target="_blank" rel="noreferrer">{children}</a>;

const Creditos = () => (
  <span>
    Simulação. Ruas: © <Fonte href="https://www.openstreetmap.org/copyright">OpenStreetMap</Fonte>, © <Fonte href="https://openmaptiles.org">OpenMapTiles</Fonte>. Mapa: Natural Earth. Cidades:{' '}
    <Fonte href="https://www.geonames.org">GeoNames</Fonte> (CC BY 4.0)
  </span>
);
