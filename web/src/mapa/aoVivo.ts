import type { Passagem, Rua, Trecho, Viagem } from '../api';
import { posicao } from './camera';
import { limitar, suave } from './percurso';

const CRUZEIRO = { altitude: 11_000, kmh: 850 };
const DECOLAGEM_KMH = 270;
const NAVIO_KMH = 35;
const ESTRADA_KMH = 60;
const ESTRADA_SEM_NOME_KMH = 65;

/** O último item que já começou. */
function atual<T>(lista: T[], comecou: (item: T) => boolean): number {
  let i = lista.length - 1;
  while (i > 0 && !comecou(lista[i]!)) i--;
  return i;
}

function voo(t: Trecho, progresso: number) {
  // Num voo curto não dá tempo de subir tudo.
  const topo = limitar(t.km / 500, 0.25, 1);
  const daPonta = Math.min(progresso, 1 - progresso) * t.km;
  const subida = suave(limitar(daPonta / Math.min(220, t.km / 2.5), 0, 1));
  return { altitude: Math.round((CRUZEIRO.altitude * topo * subida) / 100) * 100, kmh: Math.round((DECOLAGEM_KMH + (CRUZEIRO.kmh - DECOLAGEM_KMH) * subida * topo ** 0.3) / 10) * 10 };
}

export type AoVivo = {
  trecho: Trecho;
  /** Horas simuladas desde a postagem. */
  horas: number;
  kmh: number;
  /** Só em voo. */
  altitude?: number;
  /** O fuso do lugar onde o pacote está. */
  fuso: string;
  passagem?: Passagem;
  rua?: Rua;
  proximaRua?: Rua;
};

/** O que o painel mostra em um instante da viagem. */
export function aoVivo(viagem: Pick<Viagem, 'trechos'>, tempo: number): AoVivo {
  const { indice, progresso } = posicao(viagem, tempo);
  const t = viagem.trechos[indice]!;
  const horas = t.horasAntes + t.horas * progresso;
  if (t.modo === 'parado') return { trecho: t, horas, kmh: 0, fuso: t.eventos[0]!.fuso };

  const passagem = t.passagens[atual(t.passagens, (p) => p.de <= progresso)];
  const fuso = passagem?.fuso ?? t.eventos[0]!.fuso;
  const comum = { trecho: t, horas, fuso, passagem };
  if (t.modo === 'aviao') return { ...comum, ...voo(t, progresso) };
  if (t.modo === 'barco') {
    const daPonta = Math.min(progresso, 1 - progresso) * t.km;
    return { ...comum, kmh: Math.max(6, Math.round(NAVIO_KMH * suave(limitar(daPonta / 12, 0, 1)))) };
  }
  const i = t.ruas ? t.ruas.findIndex((r) => progresso < r.ate) : -1;
  const rua = t.ruas && (t.ruas[i] ?? t.ruas.at(-1));
  return { ...comum, kmh: rua?.kmh ?? (t.modo === 'carteiro' ? 5 : ESTRADA_KMH), rua, proximaRua: i >= 0 ? t.ruas![i + 1] : undefined };
}

export const nomeDaRua = (r: Rua) => r.nome || (r.sigla ? '' : r.kmh >= ESTRADA_SEM_NOME_KMH ? 'Estrada sem nome' : 'Rua sem nome');

/** "França": ["Occitanie": "Montpellier", "Toulouse"], na ordem da viagem. Os mares entram como um país sem estados. */
export type Grupo = { pais: string | null; estado: string | null; lugares: { nome: string; ordem: number }[] };
export function agrupar(passagens: Passagem[]): Grupo[] {
  const grupos: Grupo[] = [];
  passagens.forEach((p, ordem) => {
    const [pais, estado, nome] = 'mar' in p ? [null, null, p.mar] : [p.pais, p.estado, p.cidade];
    let grupo = grupos.at(-1);
    if (!grupo || grupo.pais !== pais || grupo.estado !== estado) grupos.push((grupo = { pais, estado, lugares: [] }));
    if (!grupo.lugares.some((l) => l.nome === nome)) grupo.lugares.push({ nome, ordem });
  });
  return grupos;
}

/** Por quantos lugares diferentes a viagem passou. */
export function contarLugares({ trechos, origem, destino }: Viagem) {
  const cidades = [origem, destino.cidade, ...trechos.flatMap((t) => t.passagens.flatMap((p) => ('cidade' in p ? [{ ...p, nome: p.cidade }] : [])))];
  const contar = (chave: (c: (typeof cidades)[number]) => string | null) => new Set(cidades.map(chave).filter(Boolean)).size;
  return {
    paises: contar((c) => c.pais),
    estados: contar((c) => c.estado && `${c.pais}|${c.estado}`),
    cidades: contar((c) => `${c.pais}|${c.estado}|${c.nome}`),
  };
}
