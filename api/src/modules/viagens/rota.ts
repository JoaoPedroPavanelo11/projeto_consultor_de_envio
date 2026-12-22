import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { distanciaKm, maiorTravessiaKm, type Ponto } from './geografia.js';
import type { Rua } from './estradas.js';

export type Modo = 'caminhao' | 'aviao' | 'barco';
export const MODALIDADES = ['expresso', 'economico'] as const;
export type Modalidade = (typeof MODALIDADES)[number];
/** Aeroporto ou porto, onde a carga troca de transporte. */
export type Terminal = Ponto & { tipo: 'aeroporto' | 'porto'; /** Como aparece na viagem: "Lyon (LYS)". */ nome: string; pais: string; fuso: string; central: boolean; soNacional?: boolean };
export type Perna = {
  modo: Modo;
  km: number;
  horas: number;
  de: Ponto;
  para: Ponto;
  terminal?: Terminal;
  /** O caminho de verdade, quando não é o mais curto entre as pontas. */
  pontos?: Ponto[];
  ruas?: Rua[];
};

const ler = (arquivo: string) => readFileSync(new URL(`../../../dados/${arquivo}`, import.meta.url));

/** Aeroportos que concentram carga: ligam continentes e recebem voos dos menores. */
const CENTRAIS = new Set(
  ('GRU VCP MAO BOG LIM SCL EZE PTY MEX MIA MEM SDF ATL JFK ORD DFW LAX ANC YYZ YVR HNL ' +
    'LHR CDG FRA LEJ AMS MAD LIS MXP WAW CPH IST SVO ' +
    'DXB DOH RUH TLV CAI ADD NBO LOS JNB CMN DSS ' +
    'DEL BOM ALA HKG PVG PEK ICN NRT TPE SIN BKK KUL CGK MNL SYD MEL PER AKL').split(' '),
);
/** Grandes, mas dentro da cidade e só com voos nacionais, ou quase: carga de outro país pousa no vizinho. */
const SO_NACIONAIS = new Set('CGH SDU ITM DCA LGA DAL'.split(' '));
const AEROPORTOS = (JSON.parse(ler('aeroportos.json').toString()) as [string, string, string, number, number, string][]).map(
  ([iata, cidade, pais, lat, lon, fuso]): Terminal => ({ tipo: 'aeroporto', nome: `${cidade} (${iata})`, pais, lat, lon, fuso, central: CENTRAIS.has(iata), soNacional: SO_NACIONAIS.has(iata) }),
);
const PRINCIPAIS = AEROPORTOS.filter((a) => a.central);
const PORTOS = (JSON.parse(ler('portos.json').toString()) as [string, string, number, number, string][]).map(
  ([nome, pais, lat, lon, fuso]): Terminal => ({ tipo: 'porto', nome: `${nome} (porto)`, pais, lat, lon, fuso, central: false }),
);
const numeroDoPorto = new Map(PORTOS.map((p, i) => [p, i]));
/** "de-para" (o menor número primeiro) → km e as curvas do caminho: lat, lon, lat, lon… */
const NAVEGACAO = JSON.parse(gunzipSync(ler('navegacao.json.gz')).toString()) as Record<string, [km: number, curvas: number[]]>;

function navegar(a: Terminal, b: Terminal): { km: number; pontos: () => Ponto[] } | null {
  const [i, j] = [numeroDoPorto.get(a)!, numeroDoPorto.get(b)!];
  const rota = NAVEGACAO[i < j ? `${i}-${j}` : `${j}-${i}`];
  if (!rota) return null;
  const [km, curvas] = rota;
  return {
    km,
    pontos() {
      const meio: Ponto[] = [];
      for (let k = 0; k < curvas.length; k += 2) meio.push({ lat: curvas[k]!, lon: curvas[k + 1]! });
      if (i > j) meio.reverse();
      return [a, ...meio, b].map(({ lat, lon }) => ({ lat, lon }));
    },
  };
}

const VIZINHOS = 4;
/** Baías e rios largos têm ponte ou balsa; mais que isso, o caminhão não passa. */
const MAR_ATRAVESSAVEL_KM = 25;
/** Estradas dão voltas: em média, 25% a mais que a linha reta. */
const VOLTAS_DA_ESTRADA = 1.25;

type Regras = {
  estradaMaxKm: number;
  /** Até onde o caminhão vai para chegar a um aeroporto ou porto. */
  acessoMaxKm: Record<Terminal['tipo'], number>;
  terminais: Terminal['tipo'][];
  /** Descarregar, separar e carregar de novo. */
  horasNoTerminal: Record<Terminal['tipo'], number>;
  /** O que a rota tenta gastar menos: horas, no expresso; dinheiro, no econômico. */
  custo: (modo: Modo, km: number, horas: number) => number;
  custoDoTerminal: Record<Terminal['tipo'], number>;
};
export const REGRAS: Record<Modalidade, Regras> = {
  expresso: {
    estradaMaxKm: 3500,
    acessoMaxKm: { aeroporto: 900, porto: 0 },
    terminais: ['aeroporto'],
    horasNoTerminal: { aeroporto: 5, porto: 48 },
    custo: (_modo, _km, horas) => horas,
    custoDoTerminal: { aeroporto: 5, porto: 48 },
  },
  economico: {
    estradaMaxKm: 8000,
    acessoMaxKm: { aeroporto: 900, porto: 3500 },
    // O avião continua como saída para quem não tem estrada nem porto.
    terminais: ['porto', 'aeroporto'],
    horasNoTerminal: { aeroporto: 12, porto: 48 },
    // Dólares por tonelada, em números redondos: por km, o navio sai dez vezes mais barato
    // que o caminhão, e o avião, dez vezes mais caro.
    custo: (modo, km) => km * { caminhao: 0.1 * VOLTAS_DA_ESTRADA, barco: 0.01, aviao: 1 }[modo],
    custoDoTerminal: { aeroporto: 60, porto: 60 },
  },
};

const horasDe = (modo: Modo, km: number) =>
  modo === 'caminhao' ? (km * VOLTAS_DA_ESTRADA) / 60 : modo === 'aviao' ? 0.5 + km / 820 : km / 35;

const temEstrada = (a: Ponto, b: Ponto) => maiorTravessiaKm(a, b) <= MAR_ATRAVESSAVEL_KM;

function alcanceDoVoo(a: Terminal, b: Terminal): number {
  if (a.central && b.central) return 14_000;
  return a.central || b.central ? 6500 : 1500;
}

type Acesso = { terminal: Terminal; modo: Modo; km: number };

/** Os terminais mais próximos aonde dá para ir por estrada; numa ilha sem nenhum, de barco. */
function acessos(ponto: Ponto, terminais: Terminal[], maximoKm: number): Acesso[] {
  const proximos = terminais
    .map((terminal) => ({ terminal, km: distanciaKm(ponto, terminal) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3 * VIZINHOS);
  const porEstrada: typeof proximos = [];
  for (const p of proximos) {
    if (p.km > maximoKm || porEstrada.length === VIZINHOS) break;
    if (temEstrada(ponto, p.terminal)) porEstrada.push(p);
  }
  return porEstrada.length
    ? porEstrada.map((p) => ({ ...p, modo: 'caminhao' as const }))
    : proximos.slice(0, VIZINHOS).map((p) => ({ ...p, modo: 'barco' as const }));
}

type No = { ponto: Ponto; terminal?: Terminal };

/**
 * O melhor caminho de A a B (Dijkstra): o mais rápido, no expresso, ou o mais barato, no
 * econômico. Os nós são a origem, o destino, os terminais perto de cada um e os
 * aeroportos centrais: umas 70 opções, e não os 1.300 terminais do mundo.
 */
export function calcularRota(origem: Ponto, destino: Ponto, modalidade: Modalidade = 'expresso'): Perna[] {
  const regras = REGRAS[modalidade];
  const chegarA = (ponto: Ponto) =>
    new Map(regras.terminais.flatMap((tipo) => acessos(ponto, tipo === 'porto' ? PORTOS : AEROPORTOS, regras.acessoMaxKm[tipo])).map((a) => [a.terminal, a]));
  const saidas = chegarA(origem);
  const chegadas = chegarA(destino);
  const partida: No = { ponto: origem };
  const chegada: No = { ponto: destino };
  const nos: No[] = [
    partida,
    chegada,
    ...[...new Set([...saidas.keys(), ...chegadas.keys(), ...PRINCIPAIS])].map((terminal) => ({ ponto: terminal, terminal })),
  ];

  function ligar(a: No, b: No): { modo: Modo; km: number } | null {
    if (a === partida && b.terminal) return saidas.get(b.terminal) ?? null;
    if (b === chegada && a.terminal) return chegadas.get(a.terminal) ?? null;
    const km = distanciaKm(a.ponto, b.ponto);
    if (a === partida && b === chegada) return km <= regras.estradaMaxKm && temEstrada(origem, destino) ? { modo: 'caminhao', km } : null;
    if (!a.terminal || !b.terminal || a.terminal.tipo !== b.terminal.tipo) return null;
    if (a.terminal.pais !== b.terminal.pais && (a.terminal.soNacional || b.terminal.soNacional)) return null;
    if (a.terminal.tipo === 'aeroporto') return km <= alcanceDoVoo(a.terminal, b.terminal) ? { modo: 'aviao', km } : null;
    const navegacao = navegar(a.terminal, b.terminal);
    return navegacao && { modo: 'barco', km: navegacao.km };
  }

  const custos = new Map<No, number>([[partida, 0]]);
  const veioPor = new Map<No, { no: No; modo: Modo; km: number }>();
  const abertos = new Set(nos);
  while (abertos.size) {
    let atual: No | undefined;
    for (const no of abertos) if (custos.has(no) && (!atual || custos.get(no)! < custos.get(atual)!)) atual = no;
    if (!atual || atual === chegada) break;
    abertos.delete(atual);
    for (const vizinho of abertos) {
      const { modo, km } = ligar(atual, vizinho) ?? {};
      if (!modo || km === undefined) continue;
      const total = custos.get(atual)! + regras.custo(modo, km, horasDe(modo, km)) + (vizinho.terminal ? regras.custoDoTerminal[vizinho.terminal.tipo] : 0);
      if (total < (custos.get(vizinho) ?? Infinity)) {
        custos.set(vizinho, total);
        veioPor.set(vizinho, { no: atual, modo, km });
      }
    }
  }

  const pernas: Perna[] = [];
  for (let no = chegada, passo = veioPor.get(no); passo; no = passo.no, passo = veioPor.get(no)) {
    const { modo, km } = passo;
    const [a, b] = [passo.no.terminal, no.terminal];
    const pontos = a?.tipo === 'porto' && b?.tipo === 'porto' ? navegar(a, b)!.pontos() : undefined;
    pernas.unshift({ modo, km, horas: horasDe(modo, km), de: passo.no.ponto, para: no.ponto, terminal: b, ...(pontos && { pontos }) });
  }
  if (!pernas.length) throw new Error('Nenhuma rota entre os dois pontos.');
  return pernas;
}
