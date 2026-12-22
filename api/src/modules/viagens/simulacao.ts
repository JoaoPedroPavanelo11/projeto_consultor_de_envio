import type { Cidade } from '../lugares/repositorio.js';
import { arco, type Ponto } from './geografia.js';
import { calcularRota, HORAS_NO_AEROPORTO, type Modo } from './rota.js';

/** Duração da animação na velocidade 1x. */
export const DURACAO = 120;
/** Do centro de distribuição até a porta, o carteiro faz no máximo este trecho. */
const ENTREGA_KM = 4;
const HORAS_ALFANDEGA = 24;

type Etapa = {
  /** 'parado' é tempo gasto no mesmo lugar: separação, alfândega. */
  modo: Modo | 'carteiro' | 'parado';
  de: Ponto;
  para: Ponto;
  km: number;
  horas: number;
  titulo: string;
  lugar: string;
};
export type Trecho = Etapa & {
  /** Segundos desde o começo da animação, em 1x. */
  inicio: number;
  fim: number;
  /** Horas simuladas desde a postagem até o começo deste trecho. */
  horasAntes: number;
};
export type Simulacao = { duracao: number; /** Pelo caminho feito, e não em linha reta. */ km: number; horas: number; trechos: Trecho[] };

// Em escala real, o voo ocuparia quase toda a animação e a entrega duraria um
// piscar de olhos. A raiz quadrada aproxima os tempos sem inverter a ordem.
function peso({ modo, horas }: Etapa): number {
  if (modo === 'parado') return horas >= HORAS_ALFANDEGA ? 1.3 : 0.8;
  return modo === 'carteiro' ? 4 : 1.2 + Math.sqrt(horas);
}

const SAIDA: Record<Modo, string> = { caminhao: 'Na estrada', aviao: 'Em voo', barco: 'No mar' };

const soPonto = ({ lat, lon }: Ponto): Ponto => ({ lat, lon });

/** Transforma origem e destino na viagem completa, com cada trecho já no seu tempo. */
export function simular(origem: Cidade, destino: Ponto, cidadeDoDestino: Cidade): Simulacao {
  const etapas: Etapa[] = [];
  const parar = (onde: Ponto, horas: number, titulo: string, lugar: string) =>
    etapas.push({ modo: 'parado', de: onde, para: onde, km: 0, horas, titulo, lugar });

  parar(origem, 3, 'Postado', origem.nome);

  // O centro de distribuição fica no caminho, um pouco antes da porta.
  const pernas = calcularRota(origem, destino);
  const ultima = pernas.at(-1)!;
  const entrega = Math.min(ENTREGA_KM, ultima.km / 2);
  const fracaoDaEntrega = ultima.km ? entrega / ultima.km : 0;
  const centro = arco(ultima.para, ultima.de)(fracaoDaEntrega);

  let pais = origem.pais;
  const alfandega = (onde: Ponto, novo: string, lugar: string) => {
    if (novo !== pais && novo === cidadeDoDestino.pais) parar(onde, HORAS_ALFANDEGA, 'Na alfândega', lugar);
    pais = novo;
  };
  for (const perna of pernas) {
    const { aeroporto, modo } = perna;
    if (aeroporto) {
      const lugar = `${aeroporto.cidade} (${aeroporto.iata})`;
      etapas.push({ modo, de: perna.de, para: perna.para, km: perna.km, horas: perna.horas, titulo: SAIDA[modo], lugar: `Rumo a ${lugar}` });
      parar(aeroporto, HORAS_NO_AEROPORTO, 'Em separação', lugar);
      alfandega(aeroporto, aeroporto.pais, lugar);
    } else {
      const proporcao = 1 - fracaoDaEntrega;
      etapas.push({ modo, de: perna.de, para: centro, km: perna.km * proporcao, horas: perna.horas * proporcao, titulo: SAIDA[modo], lugar: `Rumo a ${cidadeDoDestino.nome}` });
      alfandega(centro, cidadeDoDestino.pais, cidadeDoDestino.nome);
    }
  }
  parar(centro, 8, 'No centro de distribuição', cidadeDoDestino.nome);
  etapas.push({ modo: 'carteiro', de: centro, para: destino, km: entrega, horas: 1.5, titulo: 'Saiu para entrega', lugar: cidadeDoDestino.nome });

  const total = etapas.reduce((soma, e) => soma + peso(e), 0);
  let segundos = 0, horas = 0;
  const trechos = etapas.map((etapa): Trecho => {
    const trecho = { ...etapa, de: soPonto(etapa.de), para: soPonto(etapa.para), inicio: segundos, fim: segundos + (peso(etapa) / total) * DURACAO, horasAntes: horas };
    segundos = trecho.fim;
    horas += etapa.horas;
    return trecho;
  });
  // Sem isto, o arredondamento poderia terminar em 119,9999.
  trechos.at(-1)!.fim = DURACAO;
  return { duracao: DURACAO, km: etapas.reduce((soma, e) => soma + e.km, 0), horas, trechos };
}
