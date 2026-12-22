import { readFileSync } from 'node:fs';
import { distanciaKm, maiorTravessiaKm, type Ponto } from './geografia.js';

export type Modo = 'caminhao' | 'aviao' | 'barco';
export type Aeroporto = Ponto & { iata: string; cidade: string; pais: string; central: boolean };
export type Perna = { modo: Modo; km: number; horas: number; de: Ponto; para: Ponto; aeroporto?: Aeroporto };

/** Aeroportos que concentram carga: ligam continentes e recebem voos dos menores. */
const CENTRAIS = new Set(
  ('GRU VCP MAO BOG LIM SCL EZE PTY MEX MIA MEM SDF ATL JFK ORD DFW LAX ANC YYZ YVR HNL ' +
    'LHR CDG FRA LEJ AMS MAD LIS MXP WAW CPH IST SVO ' +
    'DXB DOH RUH TLV CAI ADD NBO LOS JNB CMN DSS ' +
    'DEL BOM ALA HKG PVG PEK ICN NRT TPE SIN BKK KUL CGK MNL SYD MEL PER AKL').split(' '),
);

const AEROPORTOS: Aeroporto[] = (
  JSON.parse(readFileSync(new URL('../../../dados/aeroportos.json', import.meta.url), 'utf8')) as [string, string, string, number, number][]
).map(([iata, cidade, pais, lat, lon]) => ({ iata, cidade, pais, lat, lon, central: CENTRAIS.has(iata) }));
const PRINCIPAIS = AEROPORTOS.filter((a) => a.central);

const VIZINHOS = 4;
/** Baías e rios largos têm ponte ou balsa; mais que isso, o caminhão não passa. */
const MAR_ATRAVESSAVEL_KM = 25;
const ESTRADA_MAX_KM = 3500;
const ACESSO_MAX_KM = 900;
/** Estradas dão voltas: em média, 25% a mais que a linha reta. */
const VOLTAS_DA_ESTRADA = 1.25;
/** Descarregar, separar e carregar de novo em cada aeroporto. */
export const HORAS_NO_AEROPORTO = 5;

const horasDe = (modo: Modo, km: number) =>
  modo === 'caminhao' ? (km * VOLTAS_DA_ESTRADA) / 60 : modo === 'aviao' ? 0.5 + km / 820 : km / 35;

const temEstrada = (a: Ponto, b: Ponto) => maiorTravessiaKm(a, b) <= MAR_ATRAVESSAVEL_KM;

function alcanceDoVoo(a: Aeroporto, b: Aeroporto): number {
  if (a.central && b.central) return 14_000;
  return a.central || b.central ? 6500 : 1500;
}

/** Os aeroportos mais próximos aonde dá para ir por estrada; numa ilha sem aeroporto grande, de barco. */
function acessos(ponto: Ponto): { aeroporto: Aeroporto; modo: Modo; km: number }[] {
  const proximos = AEROPORTOS.map((aeroporto) => ({ aeroporto, km: distanciaKm(ponto, aeroporto) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3 * VIZINHOS);
  const porEstrada: typeof proximos = [];
  for (const p of proximos) {
    if (p.km > ACESSO_MAX_KM || porEstrada.length === VIZINHOS) break;
    if (temEstrada(ponto, p.aeroporto)) porEstrada.push(p);
  }
  return porEstrada.length
    ? porEstrada.map((p) => ({ ...p, modo: 'caminhao' as const }))
    : proximos.slice(0, VIZINHOS).map((p) => ({ ...p, modo: 'barco' as const }));
}

type No = { ponto: Ponto; aeroporto?: Aeroporto };

/**
 * Caminho mais rápido de A a B (Dijkstra). Os nós são a origem, o destino, os
 * aeroportos perto de cada um e os centrais: umas 70 opções, não as 1.146 do mundo.
 */
export function calcularRota(origem: Ponto, destino: Ponto): Perna[] {
  const saidas = new Map(acessos(origem).map((a) => [a.aeroporto, a]));
  const chegadas = new Map(acessos(destino).map((a) => [a.aeroporto, a]));
  const partida: No = { ponto: origem };
  const chegada: No = { ponto: destino };
  const nos: No[] = [
    partida,
    chegada,
    ...[...new Set([...saidas.keys(), ...chegadas.keys(), ...PRINCIPAIS])].map((aeroporto) => ({ ponto: aeroporto, aeroporto })),
  ];

  function ligar(a: No, b: No): Perna | null {
    const acesso = a === partida && b.aeroporto ? saidas.get(b.aeroporto) : b === chegada && a.aeroporto ? chegadas.get(a.aeroporto) : undefined;
    let modo: Modo, km: number;
    if (acesso) ({ modo, km } = acesso);
    else {
      km = distanciaKm(a.ponto, b.ponto);
      if (a.aeroporto && b.aeroporto) {
        if (km > alcanceDoVoo(a.aeroporto, b.aeroporto)) return null;
        modo = 'aviao';
      } else if (a === partida && b === chegada) {
        if (km > ESTRADA_MAX_KM || !temEstrada(origem, destino)) return null;
        modo = 'caminhao';
      } else return null;
    }
    return { modo, km, horas: horasDe(modo, km), de: a.ponto, para: b.ponto, aeroporto: b.aeroporto };
  }

  const horas = new Map<No, number>([[partida, 0]]);
  const veioPor = new Map<No, { no: No; perna: Perna }>();
  const abertos = new Set(nos);
  while (abertos.size) {
    let atual: No | undefined;
    for (const no of abertos) if (horas.has(no) && (!atual || horas.get(no)! < horas.get(atual)!)) atual = no;
    if (!atual || atual === chegada) break;
    abertos.delete(atual);
    for (const vizinho of abertos) {
      const perna = ligar(atual, vizinho);
      if (!perna) continue;
      const total = horas.get(atual)! + perna.horas + (vizinho.aeroporto ? HORAS_NO_AEROPORTO : 0);
      if (total < (horas.get(vizinho) ?? Infinity)) {
        horas.set(vizinho, total);
        veioPor.set(vizinho, { no: atual, perna });
      }
    }
  }

  const pernas: Perna[] = [];
  for (let passo = veioPor.get(chegada); passo; passo = veioPor.get(passo.no)) pernas.unshift(passo.perna);
  if (!pernas.length) throw new Error('Nenhuma rota entre os dois pontos.');
  return pernas;
}
