import { z } from 'zod';
import { registrar } from '../../shared/registro.js';
import { acumular, decodificar, simplificar } from './caminho.js';
import { distanciaKm, type Ponto } from './geografia.js';

export type Curva = 'esquerda' | 'direita' | 'frente' | 'rotatoria' | 'retorno';
export type Rua = {
  /** Até que fração do trecho (de 0 a 1) o caminhão fica nela. */
  ate: number;
  /** Vazio quando a rua não tem nome no OpenStreetMap. */
  nome: string;
  /** Número da estrada, como "BR-153" ou "A 42". */
  sigla?: string;
  /** Como se entra nela. */
  curva: Curva;
  kmh: number;
};
export type Estrada = { km: number; horas: number; pontos: Ponto[]; ruas: Rua[] };
/** Devolve null quando não há estrada ou o serviço não respondeu: a viagem segue em linha reta. */
export type BuscarEstrada = (de: Ponto, para: Ponto) => Promise<Estrada | null>;

const resposta = z.object({
  routes: z
    .array(
      z.object({
        distance: z.number(),
        duration: z.number(),
        legs: z.array(
          z.object({
            steps: z.array(
              z.object({
                name: z.string().max(300).default(''),
                ref: z.string().max(300).optional(),
                distance: z.number(),
                duration: z.number(),
                geometry: z.string(),
                maneuver: z.object({ type: z.string(), modifier: z.string().optional() }),
              }),
            ),
          }),
        ),
      }),
    )
    .min(1),
});

/** Caminhão é mais lento que o carro usado pelo OSRM, e para no caminho. */
const RITMO_DO_CAMINHAO = 1.25;
const VELOCIDADE_MAXIMA = 90;
/** Rampa sem nome no meio de uma avenida: não vale trocar a placa por ela. */
const RUA_CURTA_KM = 0.15;
/** Ponto longe demais de qualquer rua: melhor a linha reta do que uma rota que começa em outro lugar. */
const LONGE_DA_RUA_KM = 25;

function curvaDe({ type, modifier = '' }: { type: string; modifier?: string }): Curva {
  if (/round|rotary/.test(type)) return 'rotatoria';
  if (modifier === 'uturn') return 'retorno';
  return modifier.includes('left') ? 'esquerda' : modifier.includes('right') ? 'direita' : 'frente';
}

/** Da resposta do OSRM para o que a viagem usa. */
export function lerEstrada(dados: unknown, de: Ponto, para: Ponto): Estrada | null {
  const rota = resposta.parse(dados).routes[0]!;
  const pontos: Ponto[] = [];
  const passos: { fim: number; nome: string; sigla?: string; curva: Curva; km: number; horas: number }[] = [];
  for (const passo of rota.legs.flatMap((l) => l.steps)) {
    const trecho = decodificar(passo.geometry);
    pontos.push(...(pontos.length ? trecho.slice(1) : trecho));
    const [km, horas] = [passo.distance / 1000, (passo.duration / 3600) * RITMO_DO_CAMINHAO];
    const sigla = passo.ref?.split(';')[0]!.trim() || undefined;
    const antes = passos.at(-1);
    const mesma = antes && ((antes.nome === passo.name && antes.sigla === sigla) || (!passo.name && !sigla && km < RUA_CURTA_KM));
    if (mesma) Object.assign(antes, { fim: pontos.length - 1, km: antes.km + km, horas: antes.horas + horas });
    else passos.push({ fim: pontos.length - 1, nome: passo.name, sigla, curva: curvaDe(passo.maneuver), km, horas });
  }
  if (pontos.length < 2 || distanciaKm(de, pontos[0]!) > LONGE_DA_RUA_KM || distanciaKm(para, pontos.at(-1)!) > LONGE_DA_RUA_KM) return null;

  const km = acumular(pontos);
  const total = km.at(-1)!;
  if (total === 0) return null;
  const ruas = passos
    .filter((p) => p.km > 0)
    .map(({ fim, nome, sigla, curva, km: tamanho, horas }): Rua => ({
      ate: Math.round((km[fim]! / total) * 1e5) / 1e5,
      nome,
      ...(sigla && { sigla }),
      curva,
      kmh: Math.min(VELOCIDADE_MAXIMA, Math.max(5, Math.round(tamanho / horas) || 5)),
    }));
  return { km: rota.distance / 1000, horas: (rota.duration / 3600) * RITMO_DO_CAMINHAO, pontos: simplificar(pontos), ruas };
}

type Opcoes = { intervaloMs?: number; esperaMaximaMs?: number; prazoMs?: number; buscar?: typeof fetch };

/**
 * Ruas de verdade, de um servidor OSRM com dados do OpenStreetMap. O público pede no
 * máximo 1 consulta por segundo: elas saem em fila e, se a fila estiver longa, a
 * viagem não espera. O serviço recebe só as duas posições, já arredondadas, e nunca
 * quem pediu.
 */
export function consultarEstradas(url: string, { intervaloMs = 1000, esperaMaximaMs = 5000, prazoMs = 6000, buscar = fetch }: Opcoes = {}): BuscarEstrada {
  // Só na memória e sem ligação com ninguém: repetir a viagem não repete a consulta.
  const lembradas = new Map<string, Promise<Estrada | null>>();
  const LEMBRAR = 300;
  let livreEm = 0;

  async function consultar(de: Ponto, para: Ponto, chave: string): Promise<Estrada | null> {
    const espera = Math.max(0, livreEm - Date.now());
    if (espera > esperaMaximaMs) throw new Error('fila cheia');
    livreEm = Date.now() + espera + intervaloMs;
    if (espera) await new Promise((r) => setTimeout(r, espera));
    const res = await buscar(`${url}/route/v1/driving/${chave}?overview=false&geometries=polyline&steps=true&generate_hints=false`, {
      headers: { 'User-Agent': 'simulador-de-entregas/1.0' },
      redirect: 'error',
      signal: AbortSignal.timeout(prazoMs),
    });
    // "NoRoute" vem com 400: é uma resposta, e não uma falha.
    if (res.status === 400) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return lerEstrada(await res.json(), de, para);
  }

  return async (de, para) => {
    const chave = [de, para].map((p) => `${p.lon.toFixed(4)},${p.lat.toFixed(4)}`).join(';');
    let busca = lembradas.get(chave);
    if (!busca) {
      busca = consultar(de, para, chave);
      if (lembradas.size >= LEMBRAR) lembradas.delete(lembradas.keys().next().value!);
      lembradas.set(chave, busca);
      busca.catch(() => lembradas.delete(chave));
    }
    try {
      return await busca;
    } catch (erro) {
      // Sem a mensagem original, que poderia trazer o endereço com as posições.
      registrar('WARNING', 'consulta_de_ruas_falhou', { motivo: (erro as Error).name });
      return null;
    }
  };
}
