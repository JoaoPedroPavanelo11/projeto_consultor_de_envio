import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Viagem } from '../api';
import { Carteiro } from '../componentes/Carteiro';
import { indiceDoTrecho, type Quadro } from './camera';
import { criarMapa, type Cena } from './pintar';

type Props = {
  viagem?: Viagem;
  /** Lido a cada quadro, sem passar pelo React: o mapa redesenha até 60 vezes por segundo. */
  tempo: RefObject<number>;
  quadro: (tempo: number) => Quadro;
  cor?: string;
  area?: (largura: number, altura: number) => Cena['area'];
  detalhe?: boolean;
  /** Avança o relógio; recebe os segundos desde o quadro anterior. */
  aoAvancar?: (segundos: number) => void;
  andando?: boolean;
  descricao: string;
  className?: string;
  /** O que fica por cima do mapa, como a placa da rua. */
  children?: ReactNode;
};

export function Mapa({ viagem, tempo, quadro, cor, area, detalhe = false, aoAvancar, andando = false, descricao, className = '', children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const marcador = useRef<HTMLDivElement>(null);
  const [indice, setIndice] = useState(0);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  // O laço de desenho lê sempre as propriedades mais novas, sem precisar recomeçar.
  const atual = useRef({ viagem, quadro, cor, area, aoAvancar, andando });
  useEffect(() => void (atual.current = { viagem, quadro, cor, area, aoAvancar, andando }));

  useEffect(() => {
    const tela = canvas.current!;
    let mudou = true;
    const mapa = criarMapa(tela, detalhe, () => (mudou = true), () => setFalhou(true));
    const observador = new ResizeObserver(() => {
      mapa.ajustarTamanho();
      mudou = true;
    });
    observador.observe(tela);
    void document.fonts.ready.then(() => (mudou = true));

    let ultimo = performance.now(), pedido = 0, assinatura = '';
    const desenhar = (agora: number) => {
      pedido = requestAnimationFrame(desenhar);
      // Numa aba em segundo plano o navegador para de chamar; na volta, a viagem segue de onde estava.
      const passou = Math.min((agora - ultimo) / 1000, 0.1);
      ultimo = agora;
      const { viagem, quadro, cor, area, aoAvancar } = atual.current;
      aoAvancar?.(passou);
      const t = tempo.current;
      const q = quadro(t);
      // Nada mudou desde o último quadro: não gasta bateria redesenhando.
      const nova = `${t}|${q.centro}|${q.raioKm}|${cor}|${viagem?.codigo}`;
      if (!mudou && nova === assinatura) return;
      assinatura = nova;
      mudou = false;
      const { x, y, visivel, angulo } = mapa.pintar({ quadro: q, viagem, tempo: t, cor, area: area?.(tela.clientWidth, tela.clientHeight), nomes: detalhe, andando: atual.current.andando });
      if (!viagem || !marcador.current) return;
      setIndice(indiceDoTrecho(viagem.trechos, t));
      const voando = viagem.trechos[indiceDoTrecho(viagem.trechos, t)]!.modo === 'aviao';
      const paraEsquerda = Math.abs(angulo) > 90;
      // O desenho olha para a direita: indo para a esquerda, é espelhado, nunca de cabeça para baixo.
      const inclinacao = voando ? Math.max(-32, Math.min(32, paraEsquerda ? 180 * Math.sign(angulo) - angulo : angulo)) : 0;
      marcador.current.style.transform = `translate(${x}px, ${y}px) scaleX(${paraEsquerda ? -1 : 1}) rotate(${inclinacao}deg)`;
      marcador.current.style.visibility = visivel ? 'visible' : 'hidden';
    };
    pedido = requestAnimationFrame(desenhar);
    return () => {
      cancelAnimationFrame(pedido);
      observador.disconnect();
      mapa.fechar();
    };
  }, [detalhe, tempo, tentativa]);

  const modo = viagem?.trechos[indice]?.modo ?? 'parado';
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <canvas ref={canvas} className="absolute inset-0 size-full" role="img" aria-label={descricao} />
      {viagem && (
        <div ref={marcador} className="marcador"><Carteiro modo={modo} andando={andando && modo !== 'parado'} /></div>
      )}
      {children}
      {falhou && (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-6 text-center" role="alert">
          <p>O mapa não carregou. A viagem continua na lista ao lado.</p>
          <button className="botao-principal" onClick={() => { setFalhou(false); setTentativa(tentativa + 1); }}>Carregar o mapa</button>
        </div>
      )}
    </div>
  );
}
