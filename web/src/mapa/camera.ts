import { geoDistance, geoInterpolate } from 'd3-geo';
import type { Ponto, Trecho, Viagem } from '../api';

export type Lugar = [lon: number, lat: number];
/** O que o mapa mostra: um centro e quantos km cabem dele até a borda. */
export type Quadro = { centro: Lugar; raioKm: number };

export const TERRA_KM = 6371;
const PERTO_KM = 5.5;
const LONGE_KM = 4800;
/** Do centro à borda do globo. */
const MEIO_MUNDO_KM = (TERRA_KM * Math.PI) / 2;

export const lugar = ({ lat, lon }: Ponto): Lugar => [lon, lat];
export const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Sai e chega devagar. */
const suave = (p: number) => p * p * (3 - 2 * p);

type Rota = Pick<Viagem, 'trechos' | 'origem' | 'destino'>;

export function indiceDoTrecho(trechos: Trecho[], tempo: number): number {
  const i = trechos.findIndex((t) => tempo < t.fim);
  return i === -1 ? trechos.length - 1 : i;
}

/** Onde o carteiro está em um instante da viagem. */
export function posicao({ trechos }: Rota, tempo: number): { lugar: Lugar; indice: number; progresso: number } {
  const indice = indiceDoTrecho(trechos, tempo);
  const t = trechos[indice]!;
  const progresso = suave(limitar((tempo - t.inicio) / (t.fim - t.inicio), 0, 1));
  return { lugar: geoInterpolate(lugar(t.de), lugar(t.para))(progresso), indice, progresso };
}

const raioDoMovimento = (t: Trecho) => (t.modo === 'carteiro' ? PERTO_KM : limitar(t.km * 0.6, 45, LONGE_KM));

/** A viagem inteira na tela, centralizada no meio do caminho percorrido, e não na linha reta entre as pontas. */
export function visaoGeral({ trechos }: Rota): Quadro {
  let falta = trechos.reduce((soma, t) => soma + t.km, 0) / 2;
  const meio = trechos.find((t) => (falta -= t.km) <= 0) ?? trechos[0]!;
  const centro = geoInterpolate(lugar(meio.de), lugar(meio.para))(meio.km ? 1 + falta / meio.km : 0);
  const maisLonge = Math.max(...trechos.flatMap((t) => [t.de, t.para]).map((p) => geoDistance(lugar(p), centro))) * TERRA_KM;
  return { centro, raioKm: limitar(maisLonge * 1.2, 12, MEIO_MUNDO_KM) };
}

/**
 * Segue o carteiro. O zoom só muda enquanto ele está parado, entre um trecho e
 * outro, e depende apenas do instante: voltar no tempo mostra o mesmo quadro.
 */
export function seguir(rota: Rota, tempo: number): Quadro {
  const { trechos } = rota;
  const { lugar: centro, indice } = posicao(rota, tempo);
  if (trechos[indice]!.modo !== 'parado') return { centro, raioKm: raioDoMovimento(trechos[indice]!) };

  let primeira = indice, ultima = indice;
  while (trechos[primeira - 1]?.modo === 'parado') primeira--;
  while (trechos[ultima + 1]?.modo === 'parado') ultima++;
  const antes = trechos[primeira - 1], depois = trechos[ultima + 1];
  const de = antes ? raioDoMovimento(antes) : visaoGeral(rota).raioKm;
  const para = depois ? raioDoMovimento(depois) : de;
  const [inicio, fim] = [trechos[primeira]!.inicio, trechos[ultima]!.fim];
  // Na escala logarítmica, ir de 5.000 para 50 km parece um movimento só, sem disparar no fim.
  const p = suave(limitar((tempo - inicio) / (fim - inicio), 0, 1));
  return { centro, raioKm: de * (para / de) ** p };
}

/** Quanto ainda falta percorrer. */
export function kmRestantes({ trechos }: Rota, tempo: number): number {
  const { indice, progresso } = posicao({ trechos } as Rota, tempo);
  return trechos.slice(indice + 1).reduce((soma, t) => soma + t.km, trechos[indice]!.km * (1 - progresso));
}
