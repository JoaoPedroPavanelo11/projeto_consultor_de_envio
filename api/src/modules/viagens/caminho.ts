import { arco, distanciaKm, type Ponto } from './geografia.js';

/** Quantos km já foram andados em cada ponto do caminho. */
export function acumular(pontos: Ponto[]): number[] {
  let km = 0;
  return pontos.map((p, i) => (km += i ? distanciaKm(pontos[i - 1]!, p) : 0));
}

/** Divide o caminho em dois na fração pedida (de 0 a 1). O ponto do corte fica nas duas partes. */
export function cortar(pontos: Ponto[], fracao: number): [Ponto[], Ponto[]] {
  const km = acumular(pontos);
  const alvo = km.at(-1)! * fracao;
  const i = Math.max(1, km.findIndex((k) => k >= alvo));
  const passo = km[i]! - km[i - 1]!;
  const corte = arco(pontos[i - 1]!, pontos[i]!)(passo ? (alvo - km[i - 1]!) / passo : 0);
  return [[...pontos.slice(0, i), corte], [corte, ...pontos.slice(i)]];
}

const KM_POR_GRAU = 111.2;

/** De `p` até o segmento AB, em km. Vale para distâncias curtas, em que a Terra parece plana. */
function desvioKm(p: Ponto, a: Ponto, b: Ponto): number {
  const encolhe = Math.cos((a.lat * Math.PI) / 180);
  const [bx, by] = [(b.lon - a.lon) * encolhe, b.lat - a.lat];
  const [px, py] = [(p.lon - a.lon) * encolhe, p.lat - a.lat];
  const tamanho = bx * bx + by * by;
  const f = tamanho ? Math.min(1, Math.max(0, (px * bx + py * by) / tamanho)) : 0;
  return Math.hypot(px - f * bx, py - f * by) * KM_POR_GRAU;
}

const PRECISAO_KM = 0.004;

/**
 * Tira os pontos que não fariam diferença no mapa (Douglas-Peucker). Nas pontas da
 * viagem o mapa está perto, e a rua precisa ser exata; no meio, visto de longe,
 * centenas de metros somem num pixel. A tolerância cresce com a distância até a ponta.
 */
export function simplificar(pontos: Ponto[]): Ponto[] {
  const km = acumular(pontos);
  const total = km.at(-1)!;
  const fica = new Uint8Array(pontos.length);
  fica[0] = fica[pontos.length - 1] = 1;
  const pilha: [number, number][] = [[0, pontos.length - 1]];
  while (pilha.length) {
    const [de, ate] = pilha.pop()!;
    let pior = 0, onde = 0;
    for (let i = de + 1; i < ate; i++) {
      const tolerancia = PRECISAO_KM + 0.0015 * Math.min(km[i]!, total - km[i]!);
      const excesso = desvioKm(pontos[i]!, pontos[de]!, pontos[ate]!) / tolerancia;
      if (excesso > pior) [pior, onde] = [excesso, i];
    }
    if (pior <= 1) continue;
    fica[onde] = 1;
    pilha.push([de, onde], [onde, ate]);
  }
  return pontos.filter((_, i) => fica[i]);
}

// O formato "encoded polyline", o mesmo do OSRM e do Google: cada ponto é a diferença
// para o anterior, em 5 casas decimais (1 m). Ocupa um quinto do JSON equivalente.
export function codificar(pontos: Ponto[]): string {
  let texto = '', lat = 0, lon = 0;
  const escrever = (diferenca: number) => {
    let v = diferenca < 0 ? ~(diferenca << 1) : diferenca << 1;
    for (; v >= 32; v >>= 5) texto += String.fromCharCode((32 | (v & 31)) + 63);
    texto += String.fromCharCode(v + 63);
  };
  for (const p of pontos) {
    const [novaLat, novaLon] = [Math.round(p.lat * 1e5), Math.round(p.lon * 1e5)];
    escrever(novaLat - lat);
    escrever(novaLon - lon);
    [lat, lon] = [novaLat, novaLon];
  }
  return texto;
}

export function decodificar(texto: string): Ponto[] {
  const pontos: Ponto[] = [];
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
    pontos.push({ lat: lat / 1e5, lon: lon / 1e5 });
  }
  return pontos;
}
