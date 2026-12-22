import type { Cidade } from '../lugares/repositorio.js';
import { codificar, cortar } from './caminho.js';
import type { Rua } from './estradas.js';
import { arco, type Ponto } from './geografia.js';
import { REGRAS, type Modalidade, type Modo, type Perna } from './rota.js';

/** Duração da animação na velocidade 1x. */
export const DURACAO = 120;
/** Do centro de distribuição até a porta, o carteiro faz no máximo este trecho. */
const ENTREGA_KM = 3;
const HORAS_DA_ENTREGA = 1.5;
/** O carteiro sai de manhã ou no começo da tarde. Quem chega depois disso dorme no centro de distribuição. */
const SAI_ENTRE = [8.5, 15.5] as const;
const HORAS_NO_CENTRO = 4;
const HORAS_ALFANDEGA: Record<Modalidade, number> = { expresso: 24, economico: 72 };

export type Parada = 'postagem' | 'aeroporto' | 'porto' | 'alfandega' | 'centro';
/** Algo que aconteceu num lugar. A hora conta desde a postagem; o fuso é o de lá. */
export type Evento = { horas: number; titulo: string; lugar: string; fuso: string };
type Etapa = {
  /** 'parado' é tempo gasto no mesmo lugar: separação, alfândega. */
  modo: Modo | 'carteiro' | 'parado';
  parada?: Parada;
  de: Ponto;
  para: Ponto;
  km: number;
  horas: number;
  titulo: string;
  lugar: string;
  pontos?: Ponto[];
  ruas?: Rua[];
  /** Com as horas contadas desde o começo da etapa. */
  eventos: Evento[];
};
export type Trecho = Omit<Etapa, 'pontos'> & {
  /** Segundos desde o começo da animação, em 1x. */
  inicio: number;
  fim: number;
  /** Horas simuladas desde a postagem até o começo deste trecho. */
  horasAntes: number;
  /** O caminho feito, no formato "encoded polyline". Sem ele, vai pelo caminho mais curto. */
  caminho?: string;
};
export type Simulacao = { duracao: number; /** Pelo caminho feito, e não em linha reta. */ km: number; horas: number; trechos: Trecho[] };

// Em escala real, o voo ocuparia quase toda a animação e a entrega duraria um
// piscar de olhos. A raiz quadrada aproxima os tempos sem inverter a ordem, e o
// teto impede que semanas de navio tomem os 2 minutos.
function peso({ modo, horas }: Etapa): number {
  if (modo === 'parado') return horas >= 24 ? 1.3 : 1;
  return modo === 'carteiro' ? 4.5 : 1.8 + Math.min(4.5, Math.sqrt(horas));
}

const SAIDA: Record<Modo, string> = { caminhao: 'Na estrada', aviao: 'Em voo', barco: 'No mar' };

type Onde = { nome: string; fuso: string };
const soPonto = ({ lat, lon }: Ponto): Ponto => ({ lat, lon });

/** O que acontece em cada parada: título e em que momento dela, de 0 (chegada) a 1 (saída). */
const ROTEIROS: Record<Parada, [titulo: string, momento: number][]> = {
  postagem: [['Postado no balcão', 0], ['Pesado e etiquetado', 0.2], ['Separado por destino', 0.7]],
  aeroporto: [['Entregue no terminal de cargas', 0], ['Passou no raio X', 0.35], ['Pronto para embarcar', 0.8]],
  porto: [['Entregue no porto', 0], ['Colocado no contêiner', 0.3], ['Contêiner liberado', 0.85]],
  alfandega: [['Chegou à alfândega', 0], ['Em análise', 0.25], ['Liberado', 0.95]],
  centro: [['Chegou ao centro de distribuição', 0], ['Separado por rua', 0.5], ['Entregue ao carteiro', 0.95]],
};
/** Quem chega de avião ou navio desembarca, e só passa pelo embarque se for seguir viagem do mesmo jeito. */
const DESEMBARQUE = { aeroporto: 'Pousou e foi descarregado', porto: 'Atracou e foi descarregado' };
const EMBARCA_EM = { aeroporto: 'aviao', porto: 'barco' } as const;
const SEM_EMBARQUE: [titulo: string, momento: number] = ['Conferido e separado', 0.5];
const PARTIDA: Record<Modo, string> = { caminhao: 'Saiu de caminhão', aviao: 'Decolou', barco: 'Zarpou' };

/** Que horas são, de 0 a 24, no relógio do lugar. */
function relogio(momento: number, fuso: string): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(momento).split(':');
  return Number(h) + Number(m) / 60;
}

/** Transforma as pernas da rota na viagem completa, com cada trecho já no seu tempo. */
export function simular(origem: Cidade, destino: Ponto, cidadeDoDestino: Cidade, pernas: Perna[], { modalidade = 'expresso', postadoEm = new Date(0) }: { modalidade?: Modalidade; postadoEm?: Date } = {}): Simulacao {
  const etapas: Etapa[] = [];
  const { horasNoTerminal } = REGRAS[modalidade];
  const parar = (parada: Parada, em: Ponto, horas: number, titulo: string, { nome, fuso }: Onde, veioDe?: Modo, segueDe?: Modo) => {
    const terminal = parada === 'aeroporto' || parada === 'porto' ? parada : undefined;
    const roteiro = terminal && segueDe !== EMBARCA_EM[terminal] ? [ROTEIROS[terminal][0]!, SEM_EMBARQUE] : ROTEIROS[parada];
    const eventos = roteiro.map(([t, momento]): Evento => ({ horas: horas * momento, titulo: t, lugar: nome, fuso }));
    if (terminal && veioDe !== 'caminhao') eventos[0]!.titulo = DESEMBARQUE[terminal];
    etapas.push({ modo: 'parado', parada, de: em, para: em, km: 0, horas, titulo, lugar: nome, eventos });
  };

  parar('postagem', origem, 3, 'Postado', origem);

  // O centro de distribuição fica no caminho, um pouco antes da porta.
  const ultima = pernas.at(-1)!;
  const entrega = Math.min(ENTREGA_KM, ultima.km / 2);
  const parteDoCaminhao = ultima.km ? 1 - entrega / ultima.km : 1;
  const inteiro = ultima.pontos ?? [ultima.de, arco(ultima.de, ultima.para)(parteDoCaminhao), ultima.para];
  const [ateOCentro, ateAPorta] = ultima.pontos ? cortar(inteiro, parteDoCaminhao) : [inteiro.slice(0, 2), inteiro.slice(1)];
  const centro = ateAPorta[0]!;
  const ruasDoCaminhao = ultima.ruas?.filter((r, i, ruas) => (ruas[i - 1]?.ate ?? 0) < parteDoCaminhao);
  const ruasDoCarteiro = ultima.ruas
    ?.filter((r) => r.ate > parteDoCaminhao)
    // A pé, o carteiro vai no mesmo passo em qualquer rua.
    .map((r) => ({ ...r, ate: Math.min(1, (r.ate - parteDoCaminhao) / (1 - parteDoCaminhao)), kmh: 5 }));

  let pais = origem.pais;
  let aqui: Onde = origem;
  const alfandega = (em: Ponto, novo: string, onde: Onde) => {
    if (novo !== pais && novo === cidadeDoDestino.pais) parar('alfandega', em, HORAS_ALFANDEGA[modalidade], 'Na alfândega', onde);
    pais = novo;
  };
  const andar = (perna: Perna, para: Ponto, rumo: Onde, parte = 1, pontos = perna.pontos, ruas = perna.ruas) => {
    etapas.push({
      modo: perna.modo, de: perna.de, para, km: perna.km * parte, horas: perna.horas * parte,
      titulo: SAIDA[perna.modo], lugar: `Rumo a ${rumo.nome}`, pontos,
      ruas: ruas?.map((r) => ({ ...r, ate: Math.min(1, r.ate / parte) })),
      eventos: [{ horas: 0, titulo: PARTIDA[perna.modo], lugar: aqui.nome, fuso: aqui.fuso }],
    });
    aqui = rumo;
  };
  for (const [i, perna] of pernas.entries()) {
    const { terminal, modo } = perna;
    if (terminal) {
      andar(perna, terminal, terminal);
      parar(terminal.tipo, terminal, horasNoTerminal[terminal.tipo], 'Em separação', terminal, modo, pernas[i + 1]!.modo);
      alfandega(terminal, terminal.pais, terminal);
    } else {
      andar(perna, centro, cidadeDoDestino, parteDoCaminhao, perna.pontos && ateOCentro, ruasDoCaminhao);
      alfandega(centro, cidadeDoDestino.pais, cidadeDoDestino);
    }
  }
  const chegada = postadoEm.getTime() + etapas.reduce((soma, e) => soma + e.horas, 0) * 3_600_000;
  const pronto = relogio(chegada + HORAS_NO_CENTRO * 3_600_000, cidadeDoDestino.fuso);
  const [abre, fecha] = SAI_ENTRE;
  const espera = pronto < abre ? abre - pronto : pronto > fecha ? 24 + abre - pronto : 0;
  parar('centro', centro, HORAS_NO_CENTRO + espera, 'No centro de distribuição', cidadeDoDestino);
  etapas.push({
    modo: 'carteiro', de: centro, para: ateAPorta.at(-1)!, km: entrega, horas: HORAS_DA_ENTREGA, titulo: 'Saiu para entrega', lugar: cidadeDoDestino.nome,
    pontos: ultima.pontos && ateAPorta, ruas: ruasDoCarteiro,
    eventos: [
      { horas: 0, titulo: 'Saiu com o carteiro', lugar: cidadeDoDestino.nome, fuso: cidadeDoDestino.fuso },
      { horas: HORAS_DA_ENTREGA, titulo: 'Entregue', lugar: cidadeDoDestino.nome, fuso: cidadeDoDestino.fuso },
    ],
  });

  const total = etapas.reduce((soma, e) => soma + peso(e), 0);
  let segundos = 0, horas = 0;
  const trechos = etapas.map(({ pontos, eventos, ...etapa }): Trecho => {
    const trecho: Trecho = {
      ...etapa,
      de: soPonto(etapa.de),
      para: soPonto(etapa.para),
      inicio: segundos,
      fim: segundos + (peso({ ...etapa, eventos }) / total) * DURACAO,
      horasAntes: horas,
      eventos: eventos.map((e) => ({ ...e, horas: horas + e.horas })),
      ...(pontos && { caminho: codificar(pontos) }),
    };
    segundos = trecho.fim;
    horas += etapa.horas;
    return trecho;
  });
  // Sem isto, o arredondamento poderia terminar em 119,9999.
  trechos.at(-1)!.fim = DURACAO;
  return { duracao: DURACAO, km: etapas.reduce((soma, e) => soma + e.km, 0), horas, trechos };
}
