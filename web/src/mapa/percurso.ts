import { geoDistance, geoInterpolate } from 'd3-geo';
import type { Ponto, Trecho } from '../api';

export type Lugar = [lon: number, lat: number];
export const TERRA_KM = 6371;
export const lugar = ({ lat, lon }: Ponto): Lugar => [lon, lat];
export const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Sai e chega devagar. */
export const suave = (p: number) => p * p * (3 - 2 * p);

/** Tudo o que a animação precisa saber de um trecho, calculado uma vez só. */
export type Percurso = {
  pontos: Lugar[];
  /** Quantos km já foram andados em cada ponto. */
  km: number[];
  total: number;
  /** Fração do caminho já feita (0 a 1) e raio da câmera em km, em PASSOS instantes do trecho. */
  feito: Float64Array;
  raio: Float64Array;
};

/** O caminho vem compactado: cada ponto é a diferença para o anterior, em 5 casas decimais. */
export function decodificar(texto: string): Lugar[] {
  const pontos: Lugar[] = [];
  let i = 0, lat = 0, lon = 0;
  const ler = () => {
    let v = 0, casa = 0, b: number;
    do {
      b = texto.charCodeAt(i++) - 63;
      v |= (b & 31) << casa;
      casa += 5;
    } while (b >= 32);
    return v & 1 ? ~(v >> 1) : v >> 1;
  };
  while (i < texto.length) {
    lat += ler();
    lon += ler();
    pontos.push([lon / 1e5, lat / 1e5]);
  }
  return pontos;
}

const PASSOS = 240;
/** `raio`: de quão perto se vê o começo e o fim. `folga`: em quantos segundos o carteiro iria do centro à borda da tela. */
const RITMO: Record<Trecho['modo'], { raio: number; folga: number }> = {
  caminhao: { raio: 0.7, folga: 2.8 },
  carteiro: { raio: 0.55, folga: 3.6 },
  aviao: { raio: 14, folga: 5.5 },
  barco: { raio: 9, folga: 5.5 },
  parado: { raio: 0.7, folga: 1 },
};
const RAIO_MAXIMO = 4000;
/** Parte do tempo gasta acelerando, e outra igual freando. */
const RAMPA = 0.42;
/** Arrancada e parada, em segundos: sem isto, o carteiro sairia num tranco. */
const ARRANCADA = 0.6;

/**
 * Como num aplicativo de trânsito: nas ruas da saída e da chegada o mapa está perto e
 * tudo anda devagar; no meio, o mapa se afasta e o caminhão ganha velocidade. O zoom
 * acompanha a velocidade, então na tela o movimento parece sempre o mesmo.
 */
function ritmar(modo: Trecho['modo'], total: number, segundos: number): Pick<Percurso, 'feito' | 'raio'> {
  const { raio: perto, folga } = RITMO[modo];
  const base = Math.log(perto / folga);
  const passo = segundos / (PASSOS - 1);
  const rampa = segundos * RAMPA;
  const daPonta = (i: number) => Math.min(i, PASSOS - 1 - i) * passo;
  const velocidade = (i: number, topo: number) => Math.exp(base + (topo - base) * suave(Math.min(1, daPonta(i) / rampa)));
  const tranco = (i: number) => limitar(daPonta(i) / ARRANCADA, 0.02, 1);
  const andado = (topo: number) => {
    let km = 0;
    for (let i = 1; i < PASSOS; i++) km += velocidade(i, topo) * tranco(i) * passo;
    return km;
  };
  // Procura a velocidade do meio que faz a distância caber no tempo.
  let [menor, maior] = [base, base + 16];
  if (andado(base) < total) for (let n = 0; n < 40; n++) {
    const meio = (menor + maior) / 2;
    if (andado(meio) < total) menor = meio;
    else maior = meio;
  }
  const topo = menor;
  const feito = new Float64Array(PASSOS), raio = new Float64Array(PASSOS);
  for (let i = 0; i < PASSOS; i++) {
    feito[i] = i && feito[i - 1]! + velocidade(i, topo) * tranco(i);
    raio[i] = limitar(velocidade(i, topo) * folga, perto, Math.max(perto, Math.min(RAIO_MAXIMO, total * 0.75)));
  }
  const fim = feito[PASSOS - 1]!;
  for (let i = 0; i < PASSOS; i++) feito[i]! /= fim;
  return { feito, raio };
}

const prontos = new WeakMap<Trecho, Percurso>();
export function percursoDe(t: Trecho): Percurso {
  let percurso = prontos.get(t);
  if (!percurso) {
    const pontos = t.caminho ? decodificar(t.caminho) : [lugar(t.de), lugar(t.para)];
    let soma = 0;
    const km = pontos.map((p, i) => (soma += i ? geoDistance(pontos[i - 1]!, p) * TERRA_KM : 0));
    percurso = { pontos, km, total: soma, ...ritmar(t.modo, soma, t.fim - t.inicio) };
    prontos.set(t, percurso);
  }
  return percurso;
}

/** O valor de uma tabela no instante p (0 a 1) do trecho. */
export function naTabela(tabela: Float64Array, p: number): number {
  const i = limitar(p, 0, 1) * (PASSOS - 1);
  const antes = Math.floor(i);
  return tabela[antes]! + ((tabela[antes + 1] ?? tabela[antes]!) - tabela[antes]!) * (i - antes);
}

/** O ponto a tantos km do começo, e o índice do ponto do caminho logo depois dele. */
export function pontoEm({ pontos, km, total }: Percurso, distancia: number): { lugar: Lugar; proximo: number } {
  const d = limitar(distancia, 0, total);
  let [de, ate] = [1, pontos.length - 1];
  while (de < ate) {
    const meio = (de + ate) >> 1;
    if (km[meio]! < d) de = meio + 1;
    else ate = meio;
  }
  const passo = km[de]! - km[de - 1]!;
  return { lugar: passo ? geoInterpolate(pontos[de - 1]!, pontos[de]!)((d - km[de - 1]!) / passo) : pontos[de]!, proximo: de };
}
