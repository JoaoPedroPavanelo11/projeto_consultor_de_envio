import type { Executor } from '../../shared/banco.js';
import { distanciaKm, type Ponto } from '../viagens/geografia.js';
import * as repo from './repositorio.js';
import { normalizar } from './texto.js';

export const MAX_RESULTADOS = 20;

export const paises = repo.listarPaises;
export const estados = repo.listarEstados;

/** Sem texto, devolve as maiores cidades. */
export async function buscar(db: Executor, { pais, estado, texto }: { pais: string; estado?: string; texto: string }) {
  const inicio = normalizar(texto);
  // "東京" não tem nenhuma letra que a busca conheça: melhor nada do que uma lista sem relação.
  if (texto.trim() && !inicio) return [];
  return repo.buscarCidades(db, pais, estado ?? null, inicio, MAX_RESULTADOS);
}

const CANDIDATAS = 100;
/** Até onde uma cidade costuma ir a partir do centro, supondo 7 mil pessoas por km². */
const raioUrbanoKm = (populacao: number) => Math.sqrt(populacao / (Math.PI * 7000));

/**
 * Entre as candidatas, a cidade de um ponto. Só a distância até o centro erraria nas metrópoles: Santo Amaro
 * fica mais perto do centro de Taboão da Serra que da Sé, mas é São Paulo. Por isso,
 * entre as cidades cuja mancha urbana alcança o ponto, vale a que o tem mais "para dentro".
 */
export function escolherCidade(ponto: Ponto, candidatas: repo.Vizinha[]): repo.Cidade {
  const medidas = candidatas.map(({ populacao, ...cidade }) => {
    const km = distanciaKm(ponto, cidade);
    return { cidade, km, dentro: km / raioUrbanoKm(populacao) };
  });
  const alcancam = medidas.filter((m) => m.dentro <= 1).sort((a, b) => a.dentro - b.dentro);
  return (alcancam[0] ?? medidas.reduce((a, b) => (a.km <= b.km ? a : b))).cidade;
}

export async function cidadeDoPonto(db: Executor, ponto: Ponto): Promise<repo.Cidade> {
  // Um grau de longitude encolhe perto dos polos: por isso várias candidatas, medidas de novo em km.
  const candidatas = await repo.cidadesVizinhas(db, ponto.lat, ponto.lon, CANDIDATAS);
  // Do outro lado da linha de data, a vizinha fica a "360 graus" de distância.
  if (Math.abs(ponto.lon) > 170) candidatas.push(...(await repo.cidadesVizinhas(db, ponto.lat, ponto.lon - Math.sign(ponto.lon) * 360, CANDIDATAS)));
  if (!candidatas.length) throw new Error('Nenhuma cidade no banco: a importação de lugares não rodou.');
  return escolherCidade(ponto, candidatas);
}
