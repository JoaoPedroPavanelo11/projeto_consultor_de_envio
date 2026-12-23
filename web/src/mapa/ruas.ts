import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import type { GeoProjection } from 'd3-geo';
import { PbfReader } from 'pbf';
import { api } from '../api';
import type { Quadro } from './camera';
import { TERRA_KM, type Lugar } from './percurso';

// O mapa de ruas vem em quadrados (vector tiles) com dados do OpenStreetMap. Aqui eles
// viram desenho nas cores do app, por cima do mapa do mundo.

/** Largura real, em metros, e a menor na tela, em pixels. Da rua de bairro à rodovia. */
const VIAS = [
  { classes: ['minor', 'service', 'busway', 'track', 'raceway'], metros: 8, minimo: 0.7, cor: '#ffffff', nome: 500 },
  { classes: ['tertiary', 'secondary'], metros: 12, minimo: 1.1, cor: '#ffffff', nome: 600 },
  { classes: ['primary', 'trunk'], metros: 15, minimo: 1.6, cor: '#f6dfae', nome: 650 },
  { classes: ['motorway'], metros: 19, minimo: 2.2, cor: '#f5bf96', nome: 700 },
] as const;
const CORES = { chao: '#eaf0ee', agua: '#a9cbde', verde: '#cde5d0', predio: '#d8e0e6', pista: '#c5cfdb', trilho: 'rgb(34 38 94 / 0.35)', borda: 'rgb(34 38 94 / 0.28)', tinta: '#22265e' };
const RUA_ESTREITA = 0;

type Nome = { texto: string; peso: number; ordem: number; linha: { x: number; y: number }[] };
type Pedaco = { agua: Path2D; verde: Path2D; predios: Path2D; pistas: Path2D; trilhos: Path2D; rios: Path2D; vias: Path2D[]; nomes: Nome[]; lado: number; /** O desenho pronto, e em que tamanho ele foi feito. */ imagem?: { tela: HTMLCanvasElement; escala: number; usada: number } };

const juntar = (caminho: Path2D, f: VectorTileFeature) => {
  // Sem closePath: preencher já fecha o polígono, e nele o Chrome gastava metade do tempo da animação.
  for (const anel of f.loadGeometry()) anel.forEach((p, i) => (i ? caminho.lineTo(p.x, p.y) : caminho.moveTo(p.x, p.y)));
};

function montar(dados: ArrayBuffer): Pedaco {
  const { layers } = new VectorTile(new PbfReader(dados));
  const novo = () => new Path2D();
  const p: Pedaco = { agua: novo(), verde: novo(), predios: novo(), pistas: novo(), trilhos: novo(), rios: novo(), vias: VIAS.map(novo), nomes: [], lado: 4096 };
  const cada = (camada: string, fazer: (f: VectorTileFeature, classe: string) => void) => {
    const l = layers[camada];
    if (!l) return;
    p.lado = l.extent;
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i);
      fazer(f, String(f.properties.class));
    }
  };
  cada('water', (f) => juntar(p.agua, f));
  cada('park', (f) => f.type === 3 && juntar(p.verde, f));
  cada('building', (f) => juntar(p.predios, f));
  cada('aeroway', (f, classe) => f.type === 2 && (classe === 'runway' || classe === 'taxiway') && juntar(p.pistas, f));
  cada('waterway', (f) => juntar(p.rios, f));
  cada('transportation', (f, classe) => {
    if (f.type !== 2) return;
    const via = VIAS.findIndex((v) => (v.classes as readonly string[]).includes(classe));
    if (via >= 0) juntar(p.vias[via]!, f);
    else if (classe === 'rail') juntar(p.trilhos, f);
  });
  cada('transportation_name', (f, classe) => {
    const texto = String(f.properties.name ?? f.properties.ref ?? '');
    const via = VIAS.findIndex((v) => (v.classes as readonly string[]).includes(classe));
    if (!texto || via < 0) return;
    for (const linha of f.loadGeometry()) p.nomes.push({ texto, peso: VIAS[via]!.nome, ordem: via, linha });
  });
  p.nomes.sort((a, b) => b.ordem - a.ordem);
  return p;
}

type Endereco = { z: number; x: number; y: number };
const chaveDe = ({ z, x, y }: Endereco) => `${z}/${x}/${y}`;

const GUARDAR = 160;
const AO_MESMO_TEMPO = 6;
const DESCANSO_MS = 15_000;

/** Vale enquanto a página estiver aberta: rever a viagem não baixa o mapa de novo. */
const prontos = new Map<string, Pedaco>();
const aCaminho = new Set<string>();
let voltarEm = 0;

function buscar(endereco: Endereco, aoChegar: () => void) {
  const chave = chaveDe(endereco);
  aCaminho.add(chave);
  api.quadro(endereco)
    .then((dados) => {
      prontos.set(chave, montar(dados));
      if (prontos.size > GUARDAR) prontos.delete(prontos.keys().next().value!);
    })
    // Sem as ruas, o mapa do mundo continua valendo. Tenta de novo daqui a pouco.
    .catch(() => (voltarEm = performance.now() + DESCANSO_MS))
    .finally(() => {
      aCaminho.delete(chave);
      aoChegar();
    });
}

/** Níveis de detalhe usados. Pular de dois em dois baixa bem menos coisa. */
const NIVEIS = [14, 12, 10, 8];
/** Um pedaço nunca aparece menor que isto na tela. */
const LADO_MINIMO = 400;
const RAD = Math.PI / 180;

/** Quais pedaços cobrem a tela, do centro para fora. Vazio quando o mapa está longe demais para mostrar ruas. */
export function pedacosDaTela({ centro: [lon, lat] }: Quadro, pxPorKm: number, meiaLargura: number, meiaAltura: number): Endereco[] {
  if (Math.abs(lat) > 80) return [];
  const voltaPx = 2 * Math.PI * TERRA_KM * Math.cos(lat * RAD) * pxPorKm;
  const z = NIVEIS.find((n) => voltaPx / 2 ** n >= LADO_MINIMO);
  if (z === undefined) return [];
  const total = 2 ** z;
  const ladoPx = voltaPx / total;
  const cx = ((lon + 180) / 360) * total;
  const cy = ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * total;
  const lista: (Endereco & { longe: number })[] = [];
  for (let y = Math.floor(cy - meiaAltura / ladoPx); y <= Math.floor(cy + meiaAltura / ladoPx); y++) {
    if (y < 0 || y >= total) continue;
    for (let x = Math.floor(cx - meiaLargura / ladoPx); x <= Math.floor(cx + meiaLargura / ladoPx); x++)
      lista.push({ z, x: ((x % total) + total) % total, y, longe: Math.hypot(x + 0.5 - cx, y + 0.5 - cy) });
  }
  return lista.sort((a, b) => a.longe - b.longe).map(({ z, x, y }) => ({ z, x, y }));
}

/** Pede o que falta, começando pelo mais importante. */
export function pedir(lista: Endereco[], aoChegar: () => void) {
  if (performance.now() < voltarEm) return;
  for (const e of lista) {
    if (aCaminho.size >= AO_MESMO_TEMPO) return;
    if (!prontos.has(chaveDe(e)) && !aCaminho.has(chaveDe(e))) buscar(e, aoChegar);
  }
}

const canto = (x: number, y: number, total: number): Lugar => [(x / total) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / total))) / RAD];

type Encaixe = { pedaco: Pedaco; m: [number, number, number, number, number, number]; /** Pixels da página por unidade do pedaço. */ escala: number };

/** Onde o pedaço cai na tela. A projeção é a mesma em que ele foi feito: três cantos bastam. */
function encaixar({ z, x, y }: Endereco, pedaco: Pedaco, projecao: GeoProjection): Encaixe | null {
  const total = 2 ** z;
  const [a, b, c] = [canto(x, y, total), canto(x + 1, y, total), canto(x, y + 1, total)].map((p) => projecao(p));
  if (!a || !b || !c) return null;
  const n = pedaco.lado;
  const m: Encaixe['m'] = [(b[0] - a[0]) / n, (b[1] - a[1]) / n, (c[0] - a[0]) / n, (c[1] - a[1]) / n, a[0], a[1]];
  return { pedaco, m, escala: Math.hypot(m[0], m[1]) };
}

/** Sobra em volta do desenho, em pixels: cobre a emenda com o vizinho. */
const SOBRA = 2;
const IMAGEM_MAXIMA = 2048;

/** Desenha o pedaço numa tela à parte. É a parte cara: centenas de ruas, prédios e rios. */
function desenhar(p: Pedaco, escala: number, metro: number, tela: HTMLCanvasElement) {
  const lado = Math.ceil(p.lado * escala) + 2 * SOBRA;
  tela.width = tela.height = lado;
  const ctx = tela.getContext('2d', { alpha: false })!;
  ctx.fillStyle = CORES.chao;
  ctx.fillRect(0, 0, lado, lado);
  ctx.setTransform(escala, 0, 0, escala, SOBRA, SOBRA);
  ctx.fillStyle = CORES.verde;
  ctx.fill(p.verde);
  ctx.fillStyle = CORES.agua;
  ctx.fill(p.agua);
  ctx.fillStyle = CORES.predio;
  ctx.fill(p.predios);
  const px = Math.min(devicePixelRatio || 1, 2) / escala;
  const riscar = (caminho: Path2D, cor: string, largura: number) => {
    ctx.strokeStyle = cor;
    ctx.lineWidth = largura;
    ctx.stroke(caminho);
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  riscar(p.rios, CORES.agua, 1.5 * px);
  riscar(p.pistas, CORES.pista, Math.max(2 * px, 40 * metro));
  riscar(p.trilhos, CORES.trilho, px);
  const larguras = VIAS.map((v) => Math.max(v.minimo * px, v.metros * metro));
  // As bordas primeiro, para os cruzamentos ficarem abertos.
  p.vias.forEach((via, i) => riscar(via, CORES.borda, larguras[i]! + (larguras[i]! < 2.5 * px && i === RUA_ESTREITA ? 0 : 1.6 * px)));
  p.vias.forEach((via, i) => larguras[i]! >= 1.6 * px && riscar(via, VIAS[i]!.cor, larguras[i]!));
}

/** Com o zoom mudando, uma imagem um pouco maior ou menor passa despercebida e poupa redesenhar. */
const ESTICA = 1.4;
/** Num mergulho rápido não dá tempo de reparar: redesenha menos ainda. */
const ESTICA_NO_MERGULHO = 2.2;
/** Desenhar muitos pedaços no mesmo quadro travaria a animação. */
const NOVOS_POR_QUADRO = 2;
const ESQUECER_MS = 1500;
const comImagem = new Set<Pedaco>();
let ultimaEscala = 0;

/** Escolhe quais pedaços redesenhar agora: os que ficariam borrados e, com o zoom parado, um por vez até todos ficarem nítidos. */
function atualizarImagens(encaixes: Encaixe[], pxPorKm: number): boolean {
  const agora = performance.now();
  const densidade = Math.min(devicePixelRatio || 1, 2);
  const mudou = Math.abs(pxPorKm / ultimaEscala - 1);
  const zoomParado = mudou < 0.002;
  const estica = mudou > 0.04 ? ESTICA_NO_MERGULHO : ESTICA;
  ultimaEscala = pxPorKm;
  let falta = false, folga = 1;
  for (const { pedaco: p, escala } of encaixes) {
    const ideal = Math.min(escala * densidade, IMAGEM_MAXIMA / p.lado);
    const diferenca = p.imagem ? Math.max(ideal / p.imagem.escala, p.imagem.escala / ideal) : Infinity;
    if (diferenca > estica || (diferenca > 1.01 && zoomParado && folga-- > 0)) {
      const tela = p.imagem?.tela ?? document.createElement('canvas');
      desenhar(p, ideal, pxPorKm / 1000 / escala, tela);
      p.imagem = { tela, escala: ideal, usada: agora };
      comImagem.add(p);
    } else if (diferenca > 1.01) falta = true;
    p.imagem!.usada = agora;
  }
  // As imagens ocupam memória; as linhas de que elas foram feitas ficam, e são pequenas.
  for (const p of comImagem) {
    if (agora - p.imagem!.usada < ESQUECER_MS) continue;
    p.imagem!.tela.width = 0;
    p.imagem = undefined;
    comImagem.delete(p);
  }
  return falta;
}

/** Os pedaços que já chegaram, cada um no seu lugar da tela. `completo` diz se eles cobrem tudo. */
export function encaixarRuas(projecao: GeoProjection, lista: Endereco[]): { encaixes: Encaixe[]; completo: boolean; adiou: boolean } {
  const encaixes: Encaixe[] = [];
  let novos = NOVOS_POR_QUADRO, adiou = false;
  const incluidos = new Set<string>();
  const incluir = (e: Endereco) => {
    const chave = chaveDe(e), pedaco = prontos.get(chave);
    if (!pedaco || incluidos.has(chave)) return !!pedaco;
    if (!pedaco.imagem && novos-- <= 0) {
      adiou = true;
      return false;
    }
    incluidos.add(chave);
    // Volta para o fim da fila de descarte.
    prontos.delete(chave);
    prontos.set(chave, pedaco);
    const encaixe = encaixar(e, pedaco, projecao);
    if (encaixe) encaixes.push(encaixe);
    return true;
  };
  // Enquanto um pedaço não chega, vale a versão menos detalhada dele, por baixo das outras.
  let completo = lista.length > 0;
  for (const e of lista) {
    if (incluir(e)) continue;
    let achou = false;
    for (let sobe = 2; !achou && e.z - sobe >= 8; sobe += 2) achou = incluir({ z: e.z - sobe, x: e.x >> sobe, y: e.y >> sobe });
    completo &&= achou;
  }
  encaixes.sort((a, b) => b.escala - a.escala);
  return { encaixes, completo, adiou };
}

/** Desenha os pedaços e diz se algum ainda precisa ficar mais nítido. */
export function pintarRuas(ctx: CanvasRenderingContext2D, encaixes: Encaixe[], pxPorKm: number): boolean {
  const falta = atualizarImagens(encaixes, pxPorKm);
  for (const { pedaco: { imagem }, m, escala } of encaixes) {
    const { tela, escala: feita } = imagem!;
    const estica = escala / feita;
    const sobra = SOBRA * estica;
    ctx.drawImage(tela, m[4] - sobra, m[5] - sobra, tela.width * estica, tela.height * estica);
  }
  return falta;
}

export type Caixa = [x1: number, y1: number, x2: number, y2: number];
const REPETIR_PX = 260;

/** Escreve o nome ao longo da rua, onde ela for reta e comprida o bastante. */
export function escreverRuas(ctx: CanvasRenderingContext2D, encaixes: Encaixe[], largura: number, altura: number, fonte: string, livre: (caixa: Caixa) => boolean) {
  const escritos: { texto: string; x: number; y: number }[] = [];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { pedaco, m, escala } of encaixes) {
    for (const { texto, peso, linha } of pedaco.nomes) {
      const [p, q] = [linha[0]!, linha.at(-1)!];
      // Conta rápida antes da cara: a rua inteira é menor que uma palavra curta.
      if (linha.length < 2 || Math.hypot(q.x - p.x, q.y - p.y) * escala < 45) continue;
      const meio = linha.length >> 1;
      const [a, b] = [linha[meio - 1]!, linha[meio]!];
      const naTela = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] as const;
      const [x, y] = naTela((a.x + b.x) / 2, (a.y + b.y) / 2);
      if (x < 0 || y < 0 || x > largura || y > altura) continue;
      ctx.font = `${peso} 12px ${fonte}`;
      const meia = ctx.measureText(texto).width / 2;
      // Anda metade do texto para cada lado; se a rua acabar ou fizer curva, o nome não cabe.
      const andar = (de: number, passo: -1 | 1) => {
        let falta = meia, [ax, ay] = [x, y];
        for (let i = de; i >= 0 && i < linha.length; i += passo) {
          const [bx, by] = naTela(linha[i]!.x, linha[i]!.y);
          const d = Math.hypot(bx - ax, by - ay);
          if (d >= falta) return [ax + ((bx - ax) * falta) / d, ay + ((by - ay) * falta) / d] as const;
          falta -= d;
          [ax, ay] = [bx, by];
        }
        return null;
      };
      const [de, ate] = [andar(meio - 1, -1), andar(meio, 1)];
      if (!de || !ate || Math.hypot(ate[0] - de[0], ate[1] - de[1]) < meia * 1.94) continue;
      if (escritos.some((e) => e.texto === texto && Math.hypot(e.x - x, e.y - y) < REPETIR_PX)) continue;
      let angulo = Math.atan2(ate[1] - de[1], ate[0] - de[0]);
      if (Math.abs(angulo) > Math.PI / 2) angulo -= Math.sign(angulo) * Math.PI;
      const [lx, ly] = [Math.abs(Math.cos(angulo)) * meia + 7, Math.abs(Math.sin(angulo)) * meia + 7];
      if (!livre([x - lx, y - ly, x + lx, y + ly])) continue;
      escritos.push({ texto, x, y });
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angulo);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgb(255 255 255 / 0.92)';
      ctx.strokeText(texto, 0, 0);
      ctx.fillStyle = CORES.tinta;
      ctx.fillText(texto, 0, 0);
      ctx.restore();
    }
  }
}
