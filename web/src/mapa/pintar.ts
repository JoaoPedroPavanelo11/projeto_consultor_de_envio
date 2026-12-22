import { geoBounds, geoCentroid, geoCircle, geoDistance, geoGraticule, geoInterpolate, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Viagem } from '../api';
import urlLonge from './longe.json?url';
import urlPerto from './perto.json?url';
import { limitar, lugar, posicao, TERRA_KM, type Lugar, type Quadro } from './camera';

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

export type Cena = {
  quadro: Quadro;
  viagem?: Viagem;
  tempo: number;
  /** Cor da etiqueta: pinta os países de origem e destino. */
  cor?: string;
  /** Área da tela livre de painéis, onde o quadro é centralizado. */
  area?: { x: number; y: number; largura: number; altura: number };
  nomes?: boolean;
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

  function pintar({ quadro, viagem, tempo, cor, area, nomes = false }: Cena): Marcador {
    const { x, y, largura: l, altura: a } = area ?? { x: 0, y: 0, largura, altura };
    const angular = Math.min(quadro.raioKm / TERRA_KM, Math.PI / 2);
    const escala = Math.min(l, a) / 2 / Math.sin(angular);
    const [cx, cy] = [x + l / 2, y + a / 2];
    // Distância do centro até o canto mais longe da tela, em ângulo: o resto do mundo nem é calculado.
    const canto = Math.hypot(Math.max(cx, largura - cx), Math.max(cy, altura - cy)) / escala;
    const visivel = canto >= 0.95 ? Math.PI / 2 : Math.asin(canto) * 1.05;
    const projecao = geoOrthographic()
      .rotate([-quadro.centro[0], -quadro.centro[1]])
      .translate([cx, cy])
      .scale(escala)
      .clipAngle(visivel / RAD)
      .precision(0.5);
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

    const mundo = quadro.raioKm < DETALHE_ATE_KM ? (detalhado ?? simples) : (simples ?? detalhado);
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
    tracar(grade(quadro), CORES.grade, 1);
    if (!viagem) return { x: 0, y: 0, visivel: false, angulo: 0 };

    // ---- A viagem ----
    const agora = posicao(viagem, tempo);
    const destino = lugar(viagem.destino);
    if (quadro.raioKm < 40) {
      // A localização é aproximada: o destino é uma área de 1 km, e não um ponto.
      const circulo = (km: number) => geoCircle().center(destino).radius(km / TERRA_KM / RAD)();
      ctx.beginPath();
      caminho(circulo(1));
      ctx.fillStyle = CORES.rota;
      ctx.globalAlpha = 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;
      for (const km of [1, 2, 4, 8]) tracar(circulo(km), km === 1 ? CORES.rota : CORES.estado, 1.5);
    }
    for (const [i, t] of viagem.trechos.entries()) {
      if (t.modo === 'parado') continue;
      const linha = (de: Lugar, para: Lugar): GeoPermissibleObjects => ({ type: 'LineString', coordinates: [de, para] });
      ctx.setLineDash([2, 7]);
      if (i >= agora.indice) tracar(linha(lugar(t.de), lugar(t.para)), CORES.rota, 2.5);
      ctx.setLineDash([]);
      if (i < agora.indice) tracar(linha(lugar(t.de), lugar(t.para)), CORES.rota, 3);
      if (i === agora.indice && agora.progresso > 0) tracar(linha(lugar(t.de), agora.lugar), CORES.rota, 3);
    }

    const naTela = (p: Lugar) => (geoDistance(p, quadro.centro) < visivel ? projecao(p) : null);
    const ocupados: [number, number, number, number][] = [];
    const escrever = (p: Lugar, texto: string, peso: number, tamanho: number, bolinha: number) => {
      const ponto = naTela(p);
      if (!ponto) return;
      const [px, py] = ponto;
      ctx.font = `${peso} ${tamanho}px ${FONTE}`;
      const comprimento = ctx.measureText(texto).width;
      // O nome fica embaixo do ponto: em cima é o lugar do carteiro.
      const abaixo = py + bolinha + tamanho * 0.75;
      const caixa: [number, number, number, number] = [px - comprimento / 2 - 4, py - bolinha, px + comprimento / 2 + 4, abaixo + tamanho * 0.7];
      if (ocupados.some((o) => caixa[0] < o[2] && caixa[2] > o[0] && caixa[1] < o[3] && caixa[3] > o[1])) return;
      ocupados.push(caixa);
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
    if (nomes) {
      escrever(destino, 'Você', 700, 15, 5);
      escrever(lugar(viagem.origem), viagem.origem.nome, 700, 15, 5);
      for (const t of viagem.trechos) if (t.titulo === 'Em separação') escrever(lugar(t.de), t.lugar, 600, 13, 4);
      if (quadro.raioKm < 12) for (const km of [2, 4]) escrever([destino[0], destino[1] - km / TERRA_KM / RAD], `${km} km`, 500, 12, 0);
      if (quadro.raioKm < 700) for (const c of viagem.arredores) escrever(lugar(c), c.nome, 500, 13, 2.5);
    }

    const aqui = naTela(agora.lugar);
    if (!aqui) return { x: 0, y: 0, visivel: false, angulo: 0 };
    // Parado, ele já olha para o próximo trecho; no fim, continua olhando para onde ia.
    const rumo = viagem.trechos.slice(agora.indice).find((t) => t.modo !== 'parado')!;
    const f = viagem.trechos[agora.indice] === rumo ? agora.progresso : 0;
    // Medido na tela, entre um ponto logo atrás e outro logo à frente: num globo, o caminho mais curto é uma curva.
    const caminhoDoTrecho = geoInterpolate(lugar(rumo.de), lugar(rumo.para));
    const [atras, frente] = [projecao(caminhoDoTrecho(Math.max(0, f - 0.01)))!, projecao(caminhoDoTrecho(Math.min(1, f + 0.01)))!];
    return { x: aqui[0], y: aqui[1], visivel: true, angulo: Math.atan2(frente[1] - atras[1], frente[0] - atras[0]) / RAD };
  }

  return { ajustarTamanho, pintar, fechar: () => void (vivo = false) };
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
