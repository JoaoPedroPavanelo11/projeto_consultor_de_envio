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

/** Um grau de longitude encolhe perto dos polos: por isso várias candidatas, reordenadas em km. */
export async function maisProxima(db: Executor, ponto: Ponto): Promise<repo.Cidade> {
  const candidatas = await repo.cidadesVizinhas(db, ponto.lat, ponto.lon, 30);
  // Do outro lado da linha de data, a vizinha fica a "360 graus" de distância.
  if (Math.abs(ponto.lon) > 170) candidatas.push(...(await repo.cidadesVizinhas(db, ponto.lat, ponto.lon - Math.sign(ponto.lon) * 360, 30)));
  if (!candidatas.length) throw new Error('Nenhuma cidade no banco: a importação de lugares não rodou.');
  return candidatas.reduce((a, b) => (distanciaKm(ponto, a) <= distanciaKm(ponto, b) ? a : b));
}
