import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export type Ponto = { lat: number; lon: number };

const RAIO_KM = 6371;
const rad = (graus: number) => (graus * Math.PI) / 180;
const graus = (rad: number) => (rad * 180) / Math.PI;

/** Haversine: a menor distância entre dois pontos na superfície da Terra. */
export function distanciaKm(a: Ponto, b: Ponto): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * RAIO_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

const vetor = ({ lat, lon }: Ponto) => [Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat))] as const;

/** O caminho mais curto entre A e B (arco de círculo máximo): recebe uma fração, de 0 a 1, e devolve o ponto. */
export function arco(a: Ponto, b: Ponto): (fracao: number) => Ponto {
  const angulo = distanciaKm(a, b) / RAIO_KM;
  if (angulo < 1e-9) return () => ({ lat: a.lat, lon: a.lon });
  const [ax, ay, az] = vetor(a);
  const [bx, by, bz] = vetor(b);
  return (fracao) => {
    const pesoA = Math.sin((1 - fracao) * angulo) / Math.sin(angulo);
    const pesoB = Math.sin(fracao * angulo) / Math.sin(angulo);
    const [x, y, z] = [pesoA * ax + pesoB * bx, pesoA * ay + pesoB * by, pesoA * az + pesoB * bz];
    return { lat: graus(Math.atan2(z, Math.hypot(x, y))), lon: graus(Math.atan2(y, x)) };
  };
}

// Mapa de bits da Terra: 1 = terra, 0 = mar, uma célula a cada 0,1 grau (uns 11 km).
// Ocupa 810 KB e responde sem consultar polígonos.
const COLUNAS = 3600;
const LINHAS = 1800;
const mascara = gunzipSync(readFileSync(new URL('../../../dados/terra.bin.gz', import.meta.url)));

export function emTerra({ lat, lon }: Ponto): boolean {
  const linha = Math.min(LINHAS - 1, Math.floor((90 - lat) * 10));
  const coluna = Math.min(COLUNAS - 1, Math.floor((lon + 180) * 10));
  const i = linha * COLUNAS + coluna;
  return (mascara[i >> 3]! & (128 >> (i & 7))) !== 0;
}

// Que país ou que mar é este? Dois mapas seguidos, com uma célula a cada 0,25 grau.
const regioes = gunzipSync(readFileSync(new URL('../../../dados/regioes.bin.gz', import.meta.url)));
const nomes = JSON.parse(readFileSync(new URL('../../../dados/regioes.json', import.meta.url), 'utf8')) as { paises: (string | null)[]; mares: (string | null)[] };

/** O país (sigla) em terra ou o nome do mar. Perto da costa, a célula é grande demais e podem vir os dois. */
export function regiaoDe({ lat, lon }: Ponto): { pais: string | null; mar: string | null } {
  const i = Math.min(719, Math.floor((90 - lat) * 4)) * 1440 + Math.min(1439, Math.floor((lon + 180) * 4));
  return { pais: nomes.paises[regioes[i]!]!, mar: nomes.mares[regioes[1440 * 720 + i]!]! };
}

const PASSO_KM = 5;

/** O maior trecho seguido de mar no caminho direto entre A e B. */
export function maiorTravessiaKm(a: Ponto, b: Ponto): number {
  const passos = Math.ceil(distanciaKm(a, b) / PASSO_KM);
  const caminho = arco(a, b);
  let maior = 0, atual = 0;
  for (let i = 1; i < passos; i++) {
    atual = emTerra(caminho(i / passos)) ? 0 : atual + PASSO_KM;
    maior = Math.max(maior, atual);
  }
  return maior;
}
