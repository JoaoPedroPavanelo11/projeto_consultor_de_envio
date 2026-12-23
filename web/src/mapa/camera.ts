import { geoDistance } from 'd3-geo';
import type { Trecho, Viagem } from '../api';
import { limitar, naTabela, percursoDe, pontoEm, suave, TERRA_KM, type Lugar } from './percurso';

/** O que o mapa mostra: um centro e quantos km cabem dele até a borda. */
export type Quadro = { centro: Lugar; raioKm: number };

/** Do centro à borda do globo. */
const MEIO_MUNDO_KM = (TERRA_KM * Math.PI) / 2;

type Rota = Pick<Viagem, 'trechos'>;

export function indiceDoTrecho(trechos: Trecho[], tempo: number): number {
  const i = trechos.findIndex((t) => tempo < t.fim);
  return i === -1 ? trechos.length - 1 : i;
}

export type Posicao = {
  lugar: Lugar;
  indice: number;
  /** Quanto do trecho já foi andado, de 0 a 1. Parado, é a parte do tempo de espera que já passou. */
  progresso: number;
};

/** Onde o carteiro está em um instante da viagem. */
export function posicao({ trechos }: Rota, tempo: number): Posicao {
  const indice = indiceDoTrecho(trechos, tempo);
  const t = trechos[indice]!;
  const p = limitar((tempo - t.inicio) / (t.fim - t.inicio), 0, 1);
  if (t.modo === 'parado') return { lugar: [t.de.lon, t.de.lat], indice, progresso: p };
  const percurso = percursoDe(t);
  const progresso = naTabela(percurso.feito, p);
  return { lugar: pontoEm(percurso, progresso * percurso.total).lugar, indice, progresso };
}

/** A viagem inteira na tela, centralizada no meio do caminho percorrido, e não na linha reta entre as pontas. */
const gerais = new WeakMap<Trecho[], Quadro>();
export function visaoGeral({ trechos }: Rota): Quadro {
  const pronta = gerais.get(trechos);
  if (pronta) return pronta;
  const andando = trechos.filter((t) => t.modo !== 'parado').map(percursoDe);
  let falta = andando.reduce((soma, p) => soma + p.total, 0) / 2;
  const meio = andando.find((p) => (falta -= p.total) <= 0) ?? andando[0]!;
  const centro = pontoEm(meio, meio.total + falta).lugar;
  const maisLonge = Math.max(...andando.flatMap((p) => p.pontos).map((p) => geoDistance(p, centro))) * TERRA_KM;
  const quadro = { centro, raioKm: limitar(maisLonge * 1.2, 1, MEIO_MUNDO_KM) };
  gerais.set(trechos, quadro);
  return quadro;
}

/**
 * Segue o carteiro, mais perto quando ele anda devagar. Depende apenas do instante:
 * voltar no tempo mostra o mesmo quadro.
 */
export function seguir(rota: Rota, tempo: number): Quadro {
  const { trechos } = rota;
  const { lugar: centro, indice } = posicao(rota, tempo);
  const t = trechos[indice]!;
  if (t.modo !== 'parado') return { centro, raioKm: naTabela(percursoDe(t).raio, (tempo - t.inicio) / (t.fim - t.inicio)) };

  // Parado, vai do zoom da chegada até o da próxima saída.
  let primeira = indice, ultima = indice;
  while (trechos[primeira - 1]?.modo === 'parado') primeira--;
  while (trechos[ultima + 1]?.modo === 'parado') ultima++;
  const antes = trechos[primeira - 1], depois = trechos[ultima + 1];
  const de = antes ? naTabela(percursoDe(antes).raio, 1) : visaoGeral(rota).raioKm;
  const para = depois ? naTabela(percursoDe(depois).raio, 0) : de;
  const [inicio, fim] = [trechos[primeira]!.inicio, trechos[ultima]!.fim];
  // Na escala logarítmica, ir de 5.000 para 5 km parece um movimento só, sem disparar no fim.
  const p = suave(limitar((tempo - inicio) / (fim - inicio), 0, 1));
  return { centro, raioKm: de * (para / de) ** p };
}

/** Quanto ainda falta percorrer. */
export function kmRestantes({ trechos }: Rota, tempo: number): number {
  const { indice, progresso } = posicao({ trechos }, tempo);
  return trechos.slice(indice + 1).reduce((soma, t) => soma + t.km, trechos[indice]!.km * (1 - progresso));
}
