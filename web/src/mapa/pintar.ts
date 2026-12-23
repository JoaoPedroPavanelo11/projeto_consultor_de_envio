import { geoBounds, geoCentroid, geoCircle, geoDistance, geoGraticule, geoMercator, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Viagem } from '../api';
import urlLonge from './longe.json?url';
import urlPerto from './perto.json?url';
import { posicao, seguir, type Quadro } from './camera';
import { limitar, lugar, percursoDe, pontoEm, TERRA_KM, type Lugar, type Percurso } from './percurso';
import { encaixarRuas, escreverRuas, pedacosDaTela, pedir, pintarRuas, type Caixa } from './ruas';

type Pais = { id: string; forma: GeoPermissibleObjects; centro: Lugar; alcance: number };
type Mundo = { paises: Pais[]; estados?: GeoPermissibleObjects; rios?: GeoPermissibleObjects; lagos?: GeoPermissibleObjects };

const buscas = new Map<string, Promise<Mundo>>();
function carregar(url: string): Promise<Mundo> {
  let busca = buscas.get(url);
  if (!busca) {
    busca = fetch(url)
      .then((res) => (res.ok ? (res.json() as Promise<Topology>) : Promise.reject(new Error('O mapa não carregou.'))))
      .then((topo) => {
        const objeto = (nome: string) => topo.objects[nome] && (feature(topo, topo.objects[nome]!) as GeoPermissibleObjects);
        const paises = feature(topo, topo.objects.paises as GeometryCollection).features.map((f): Pais => {
          const centro = geoCentroid(f) as Lugar;
          const [[o, s], [l, n]] = geoBounds(f);
          // Até onde o país vai, para nem tentar desenhar os que estão fora da tela.
          const alcance = Math.max(...([[o, s], [o, n], [l, s], [l, n]] as Lugar[]).map((canto) => geoDistance(centro, canto)));
          return { id: String(f.id), forma: f, centro, alcance: l < o || alcance > 1 ? Math.PI : alcance };
        });
        return { paises, estados: objeto('estados'), rios: objeto('rios'), lagos: objeto('lagos') };
      });
    // Uma falha de rede não fica guardada: a próxima tentativa busca de novo.
    busca.catch(() => buscas.delete(url));
    buscas.set(url, busca);
  }
  return busca;
}

const CORES = { mar: '#a9cbde', grade: 'rgb(34 38 94 / 0.1)', terra: '#f7f9f6', linha: 'rgb(34 38 94 / 0.55)', estado: 'rgb(34 38 94 / 0.2)', rio: '#a9cbde', tinta: '#22265e', rota: '#c0232b' };
const RAD = Math.PI / 180;
const FONTE = '"Archivo Variable", system-ui, sans-serif';
/** Acima deste raio basta o desenho simples do mundo. */
const DETALHE_ATE_KM = 2600;
/** Abaixo deste raio, a curva da Terra não aparece mais. */
const PLANO_ATE_KM = 160;
/** Quantos segundos de viagem à frente as ruas são buscadas. */
const ADIANTE = 1.6;

export type Cena = {
  quadro: Quadro;
  viagem?: Viagem;
  tempo: number;
  /** Cor da etiqueta: pinta os países de origem e destino. */
  cor?: string;
  /** Área da tela livre de painéis, onde o quadro é centralizado. */
  area?: { x: number; y: number; largura: number; altura: number };
  /** Escreve nomes e, de perto, mostra o mapa de ruas. */
  nomes?: boolean;
  /** O carteiro está andando: vale a pena buscar as ruas mais adiante. */
  andando?: boolean;
};
/** Posição na tela, para o desenho do carteiro, que fica por cima do mapa. Ângulo em graus: 0 é direita, 90 é para baixo. */
export type Marcador = { x: number; y: number; visivel: boolean; angulo: number };

export function criarMapa(canvas: HTMLCanvasElement, comDetalhe: boolean, aoCarregar: () => void, aoFalhar: () => void) {
  const ctx = canvas.getContext('2d')!;
  let largura = 0, altura = 0;
  let simples: Mundo | undefined, detalhado: Mundo | undefined;
  let vivo = true;
  const pronto = (guardar: (m: Mundo) => void) => (m: Mundo) => {
    if (!vivo) return;
    guardar(m);
    aoCarregar();
  };
  carregar(urlLonge).then(pronto((m) => (simples = m)), () => vivo && aoFalhar());
  if (comDetalhe) carregar(urlPerto).then(pronto((m) => (detalhado = m)), () => vivo && aoFalhar());

  function ajustarTamanho() {
    const escala = Math.min(devicePixelRatio || 1, 2);
    ({ clientWidth: largura, clientHeight: altura } = canvas);
    canvas.width = Math.round(largura * escala);
    canvas.height = Math.round(altura * escala);
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
  }

  function pintar({ quadro, viagem, tempo, cor, area, nomes = false, andando = false }: Cena): Marcador {
    const { x, y, largura: l, altura: a } = area ?? { x: 0, y: 0, largura, altura };
    const angular = Math.min(quadro.raioKm / TERRA_KM, Math.PI / 2);
    const escala = Math.min(l, a) / 2 / Math.sin(angular);
    const [cx, cy] = [x + l / 2, y + a / 2];
    // Distância do centro até o canto mais longe da tela, em ângulo: o resto do mundo nem é calculado.
    const canto = Math.hypot(Math.max(cx, largura - cx), Math.max(cy, altura - cy)) / escala;
    const visivel = canto >= 0.95 ? Math.PI / 2 : Math.asin(canto) * 1.05;
    const [lon, lat] = quadro.centro;
    // De longe, um globo. De perto, a projeção plana em que vêm as ruas: os pedaços se encaixam sem emenda,
    // e a diferença entre as duas é de poucos pixels no canto da tela.
    const projecao =
      quadro.raioKm < PLANO_ATE_KM && Math.abs(lat) < 80
        ? geoMercator().rotate([-lon, 0]).center([0, lat]).translate([cx, cy]).scale(escala * Math.cos(lat * RAD)).clipExtent([[-20, -20], [largura + 20, altura + 20]]).precision(0.5)
        : geoOrthographic().rotate([-lon, -lat]).translate([cx, cy]).scale(escala).clipAngle(visivel / RAD).precision(0.5);
    const caminho = geoPath(projecao, ctx);
    const tracar = (forma: GeoPermissibleObjects, traco: string, espessura: number) => {
      ctx.beginPath();
      caminho(forma);
      ctx.strokeStyle = traco;
      ctx.lineWidth = espessura;
      ctx.stroke();
    };

    ctx.clearRect(0, 0, largura, altura);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.fillStyle = CORES.mar;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(escala, 1e5), 0, 2 * Math.PI);
    ctx.fill();

    // ---- Ruas ----
    const pxPorKm = escala / TERRA_KM;
    const lista = nomes ? pedacosDaTela(quadro, pxPorKm, Math.max(cx, largura - cx), Math.max(cy, altura - cy)) : [];
    const { encaixes, completo, adiou } = encaixarRuas(projecao, lista);

    // ---- O mundo, quando as ruas não cobrem a tela toda ----
    const mundo = completo ? undefined : quadro.raioKm < DETALHE_ATE_KM ? (detalhado ?? simples) : (simples ?? detalhado);
    if (mundo) {
      const daViagem = new Set(viagem && [viagem.origem.pais, viagem.destino.cidade.pais]);
      for (const pais of mundo.paises) {
        if (geoDistance(pais.centro, quadro.centro) > pais.alcance + visivel) continue;
        ctx.beginPath();
        caminho(pais.forma);
        ctx.fillStyle = CORES.terra;
        ctx.fill();
        if (cor && daViagem.has(pais.id)) {
          // De perto a cor sai aos poucos: a tela inteira de uma cor só não ajudaria a se localizar.
          ctx.globalAlpha = limitar(Math.log(quadro.raioKm / 60) / Math.log(10), 0, 1);
          ctx.fillStyle = cor;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = CORES.linha;
        ctx.lineWidth = quadro.raioKm > 1500 ? 0.6 : 1;
        ctx.stroke();
      }
      if (mundo.lagos) {
        ctx.beginPath();
        caminho(mundo.lagos);
        ctx.fillStyle = CORES.mar;
        ctx.fill();
      }
      if (quadro.raioKm < 1500) {
        if (mundo.rios) tracar(mundo.rios, CORES.rio, 1.5);
        if (mundo.estados) tracar(mundo.estados, CORES.estado, 1);
      }
    }
    if (!completo) tracar(grade(quadro), CORES.grade, 1);
    if (!viagem) return { x: 0, y: 0, visivel: false, angulo: 0 };

    if ((encaixes.length && pintarRuas(ctx, encaixes, pxPorKm)) || adiou) aoCarregar();
    if (nomes) {
      const depois = andando ? seguir(viagem, Math.min(viagem.duracao, tempo + ADIANTE)) : quadro;
      pedir([...lista, ...(andando ? pedacosDaTela(depois, (pxPorKm * quadro.raioKm) / depois.raioKm, l / 2, a / 2) : [])], aoCarregar);
    }

    // ---- A viagem ----
    const agora = posicao(viagem, tempo);
    const destino = lugar(viagem.destino);
    if (quadro.raioKm < 40) {
      // A localização é aproximada: o destino é uma área de 1 km, e não um ponto.
      const circulo = (km: number) => geoCircle().center(destino).radius(km / TERRA_KM / RAD)();
      ctx.setLineDash([10, 8]);
      for (const km of quadro.raioKm > 1.5 ? [1, 2, 4, 8] : [1]) tracar(circulo(km), km === 1 ? CORES.rota : CORES.estado, 1.5);
      ctx.setLineDash([]);
    }
    const traco = quadro.raioKm < 4 ? 5 : 3;
    for (const [i, t] of viagem.trechos.entries()) {
      if (t.modo === 'parado') continue;
      const percurso = percursoDe(t);
      const feito = i < agora.indice ? percurso.total : i > agora.indice ? 0 : percurso.total * agora.progresso;
      ctx.setLineDash([2, traco + 4]);
      if (feito < percurso.total) tracar(pedaco(percurso, feito, percurso.total, quadro, canto), CORES.rota, traco - 0.5);
      ctx.setLineDash([]);
      if (feito > 0) tracar(pedaco(percurso, 0, feito, quadro, canto), CORES.rota, traco);
    }

    const naTela = (p: Lugar) => (geoDistance(p, quadro.centro) < visivel * 1.1 ? projecao(p) : null);
    const ocupados: Caixa[] = [];
    const livre = (caixa: Caixa) => {
      if (ocupados.some((o) => caixa[0] < o[2] && caixa[2] > o[0] && caixa[1] < o[3] && caixa[3] > o[1])) return false;
      ocupados.push(caixa);
      return true;
    };
    const escrever = (p: Lugar, texto: string, peso: number, tamanho: number, bolinha: number) => {
      const ponto = naTela(p);
      if (!ponto) return;
      const [px, py] = ponto;
      ctx.font = `${peso} ${tamanho}px ${FONTE}`;
      const comprimento = ctx.measureText(texto).width;
      // O nome fica embaixo do ponto: em cima é o lugar do carteiro.
      const abaixo = py + bolinha + tamanho * 0.75;
      if (!livre([px - comprimento / 2 - 4, py - bolinha, px + comprimento / 2 + 4, abaixo + tamanho * 0.7])) return;
      if (bolinha) {
        ctx.beginPath();
        ctx.arc(px, py, bolinha, 0, 2 * Math.PI);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = CORES.tinta;
        ctx.lineWidth = 1.75;
        ctx.stroke();
      }
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgb(247 249 246 / 0.9)';
      ctx.strokeText(texto, px, abaixo);
      ctx.fillStyle = CORES.tinta;
      ctx.fillText(texto, px, abaixo);
    };
    const aqui = naTela(agora.lugar);
    if (nomes) {
      // O lugar do carteiro, para nenhum nome ficar atrás dele.
      if (aqui) livre([aqui[0] - 26, aqui[1] - 58, aqui[0] + 26, aqui[1] + 4]);
      const porta = percursoDe(viagem.trechos.at(-1)!).pontos.at(-1)!;
      escrever(porta, 'Você', 700, 15, 5);
      escrever(lugar(viagem.origem), viagem.origem.nome, 700, 15, 5);
      for (const t of viagem.trechos) if (t.parada === 'aeroporto' || t.parada === 'porto') escrever(lugar(t.de), t.lugar, 600, 13, 4);
      if (quadro.raioKm < 12 && quadro.raioKm > 1.5) for (const km of [2, 4]) escrever([destino[0], destino[1] - km / TERRA_KM / RAD], `${km} km`, 500, 12, 0);
      if (quadro.raioKm < 3) escreverRuas(ctx, encaixes, largura, altura, FONTE, livre);
      // A origem e o destino já têm nome no mapa. De longe, só entram as cidades do trecho atual.
      const jaTem = new Set([viagem.origem.nome, viagem.destino.cidade.nome]);
      for (const [i, t] of viagem.trechos.entries())
        if (i === agora.indice || quadro.raioKm < 1200) for (const p of t.passagens) if ('cidade' in p && !jaTem.has(p.cidade)) escrever(lugar(p), p.cidade, 600, 13, 2.5);
      if (quadro.raioKm < 700) for (const c of viagem.arredores) escrever(lugar(c), c.nome, 500, 13, 2.5);
    }

    if (!aqui) return { x: 0, y: 0, visivel: false, angulo: 0 };
    // Parado, ele já olha para o próximo trecho; no fim, continua olhando para onde ia.
    const rumo = viagem.trechos.slice(agora.indice).find((t) => t.modo !== 'parado')!;
    const percurso = percursoDe(rumo);
    const km = viagem.trechos[agora.indice] === rumo ? agora.progresso * percurso.total : 0;
    // Medido na tela, entre um ponto logo atrás e outro logo à frente: num globo, o caminho mais curto é uma curva.
    const folga = Math.min(quadro.raioKm * 0.04, percurso.total / 2);
    const [atras, frente] = [pontoEm(percurso, km - folga), pontoEm(percurso, km + folga)].map((p) => projecao(p.lugar)!) as [Lugar, Lugar];
    return { x: aqui[0], y: aqui[1], visivel: true, angulo: Math.atan2(frente[1] - atras[1], frente[0] - atras[0]) / RAD };
  }

  return { ajustarTamanho, pintar, fechar: () => void (vivo = false) };
}

/**
 * O caminho entre dois quilômetros. De longe, 200 pontos bastam; de perto, entram todos,
 * mas só os que ficam em volta da tela.
 */
function pedaco(percurso: Percurso, deKm: number, ateKm: number, { centro, raioKm }: Quadro, canto: number): GeoPermissibleObjects {
  const { pontos, km, total } = percurso;
  const [comeco, fim] = [pontoEm(percurso, deKm), pontoEm(percurso, ateKm)];
  const espaco = raioKm > 30 ? Math.max(total / 200, raioKm / 150) : 0;
  const perto = raioKm > 30 ? Infinity : canto * TERRA_KM * 1.6;
  const encolhe = Math.cos(centro[1] * RAD);
  const linhas: Lugar[][] = [];
  let linha: Lugar[] = [comeco.lugar], ultimo = deKm, dentro = true;
  const longe = ([lon, lat]: Lugar) => Math.hypot((lon - centro[0]) * encolhe, lat - centro[1]) * RAD * TERRA_KM > perto;
  for (let i = deKm > 0 ? comeco.proximo : 1; i < pontos.length && km[i]! < ateKm; i++) {
    if (km[i]! - ultimo < espaco) continue;
    // Um segmento comprido pode cruzar a tela com as duas pontas fora: só corta entre pontos próximos.
    if (longe(pontos[i]!) && km[i]! - ultimo < perto / 2) {
      if (dentro) linha.push(pontos[i]!);
      dentro = false;
    } else {
      if (!dentro) {
        linhas.push(linha);
        linha = [pontos[i - 1]!];
      }
      dentro = true;
      linha.push(pontos[i]!);
    }
    ultimo = km[i]!;
  }
  if (!dentro) {
    linhas.push(linha);
    linha = [pontos[Math.max(0, fim.proximo - 1)]!];
  }
  linha.push(fim.lugar);
  linhas.push(linha);
  return { type: 'MultiLineString', coordinates: linhas };
}

/** Linhas de latitude e longitude ao redor do centro, mais juntas de perto: sem elas, o chão pareceria parado. */
function grade({ centro: [lon, lat], raioKm }: Quadro): GeoPermissibleObjects {
  if (raioKm > 1500) return geoGraticule()();
  const passo = raioKm > 400 ? 5 : raioKm > 100 ? 1 : raioKm > 25 ? 0.2 : 0.02;
  // O número de linhas é parecido em qualquer zoom. Longe do equador, cada grau de longitude é mais curto.
  const alcance = Math.min(60, (raioKm / 111) * 4);
  const largura = Math.min(180, alcance / Math.max(0.1, Math.cos(lat * RAD)));
  const redondo = (v: number) => Math.round(v / passo) * passo;
  const [norte, sul] = [Math.min(88, redondo(lat + alcance)), Math.max(-88, redondo(lat - alcance))];
  return geoGraticule().step([passo, passo]).extent([[redondo(lon - largura), sul], [redondo(lon + largura), norte]])();
}
