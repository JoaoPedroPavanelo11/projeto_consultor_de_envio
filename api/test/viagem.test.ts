import { gzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cidade } from '../src/modules/lugares/repositorio.js';
import { consultarQuadros, filtrarCamadas } from '../src/modules/mapa/quadros.js';
import { acumular, codificar, cortar, decodificar, simplificar } from '../src/modules/viagens/caminho.js';
import { consultarEstradas, lerEstrada, type Estrada } from '../src/modules/viagens/estradas.js';
import { distanciaKm, regiaoDe, type Ponto } from '../src/modules/viagens/geografia.js';
import { amostrar } from '../src/modules/viagens/passagens.js';
import { calcularRota } from '../src/modules/viagens/rota.js';
import { simular } from '../src/modules/viagens/simulacao.js';
import type { Banco } from '../src/shared/banco.js';
import { registrar } from '../src/shared/registro.js';
import { appDeTeste, carregarLugares, limpar, navegador, novoVisitante, prepararBanco } from './apoio.js';

const cidade = (nome: string, pais: string, lat: number, lon: number, fuso = 'UTC'): Cidade => ({ id: 1, nome, pais, estado: null, lat, lon, fuso });
const bauru = cidade('Bauru', 'BR', -22.31, -49.06, 'America/Sao_Paulo');
const jau = cidade('Jaú', 'BR', -22.3, -48.56, 'America/Sao_Paulo');
const lyon = cidade('Lyon', 'FR', 45.75, 4.85, 'Europe/Paris');
const pequim = cidade('Pequim', 'CN', 39.91, 116.4, 'Asia/Shanghai');

/** Uma estrada em ziguezague de Jaú a Bauru, como o OSRM devolveria. */
const zigue = Array.from({ length: 51 }, (_, i): Ponto => ({ lat: -22.3 - (i % 2) * 0.01, lon: -48.56 - i * 0.01 }));
const passo = (de: number, ate: number, name: string, extra: object = {}) => ({
  name, distance: 1000 * (ate - de), duration: 60 * (ate - de), geometry: codificar(zigue.slice(de, ate + 1)), maneuver: { type: 'turn', modifier: 'left' }, ...extra,
});
const doOsrm = {
  code: 'Ok',
  routes: [{
    distance: 52_000, duration: 3000,
    legs: [{ steps: [passo(0, 5, 'Rua das Flores'), passo(5, 6, 'Rua das Flores'), passo(6, 40, '', { ref: 'SP-225; BR-1', maneuver: { type: 'roundabout', modifier: 'right' } }), passo(40, 50, 'Avenida Brasil')] }],
  }],
};
const responder = (corpo: unknown, status = 200) => vi.fn(async (..._args: Parameters<typeof fetch>) => new Response(Buffer.isBuffer(corpo) ? new Uint8Array(corpo) : JSON.stringify(corpo), { status }));

let registros: string[] = [];
beforeEach(() => {
  registros = [];
  registrar.emTeste = (linha) => registros.push(linha);
});
afterEach(() => (registrar.emTeste = undefined));

describe('caminho', () => {
  it('compacta e descompacta sem perder mais que 1 metro, também cruzando a linha de data', () => {
    const pontos = [{ lat: 45.76404, lon: 4.83566 }, { lat: -22.31472, lon: -49.06058 }, { lat: 0, lon: 179.99999 }, { lat: -0.00001, lon: -180 }];
    decodificar(codificar(pontos)).forEach((p, i) => expect(distanciaKm(p, pontos[i]!)).toBeLessThan(0.001));
    // Exemplo da documentação do formato.
    expect(codificar([{ lat: 38.5, lon: -120.2 }, { lat: 40.7, lon: -120.95 }, { lat: 43.252, lon: -126.453 }])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  });

  it('corta no quilômetro certo e mantém as duas partes ligadas', () => {
    const [antes, depois] = cortar(zigue, 0.9);
    expect(antes.at(-1)).toEqual(depois[0]);
    expect(acumular(antes).at(-1)! / acumular(zigue).at(-1)!).toBeCloseTo(0.9, 6);
  });

  it('simplifica sem sair da rua perto das pontas', () => {
    // Uma reta de 100 km com um ponto a cada 100 m e um desvio de 20 m: some no meio, fica na saída.
    const reta = Array.from({ length: 1001 }, (_, i): Ponto => ({ lat: i === 3 || i === 500 ? 0.00018 : 0, lon: i * 0.0009 }));
    const menor = simplificar(reta);
    expect(menor.length).toBeLessThan(10);
    expect(menor).toContain(reta[3]);
    expect(menor).not.toContain(reta[500]);
  });
});

describe('ruas de verdade', () => {
  it('junta as ruas repetidas e guarda nome, número, curva e velocidade', () => {
    const { ruas, km, pontos } = lerEstrada(doOsrm, jau, bauru)!;
    expect(ruas.map(({ nome, sigla, curva }) => [nome, sigla, curva])).toEqual([
      ['Rua das Flores', undefined, 'esquerda'],
      ['', 'SP-225', 'rotatoria'],
      ['Avenida Brasil', undefined, 'esquerda'],
    ]);
    expect(ruas.at(-1)!.ate).toBe(1);
    // 60 km/h de carro viram 48 de caminhão.
    expect(ruas[0]!.kmh).toBe(48);
    expect(km).toBe(52);
    expect(distanciaKm(pontos[0]!, zigue[0]!)).toBeLessThan(0.001);
  });

  it('recusa uma rota que começa longe do ponto pedido', () => {
    expect(lerEstrada(doOsrm, lyon, bauru)).toBeNull();
  });

  it('manda só as posições, sem dizer quem pediu, e não repete a consulta', async () => {
    const buscar = responder(doOsrm);
    const estradas = consultarEstradas('https://osrm.exemplo', { buscar, intervaloMs: 0 });
    const [a, b] = await Promise.all([estradas(jau, bauru), estradas(jau, bauru)]);
    expect(a).toBe(b);
    expect(a!.ruas).toHaveLength(3);
    expect(buscar).toHaveBeenCalledTimes(1);
    const [url, opcoes] = buscar.mock.calls[0]!;
    expect(url).toMatch(/^https:\/\/osrm\.exemplo\/route\/v1\/driving\/-48\.5600,-22\.3000;-49\.0600,-22\.3100\?/);
    expect(opcoes!.headers).toEqual({ 'User-Agent': 'simulador-de-entregas/1.0' });
  });

  it('respeita 1 consulta por segundo, e quem esperaria demais segue sem ruas', async () => {
    vi.useFakeTimers();
    try {
      const buscar = responder(doOsrm);
      const estradas = consultarEstradas('https://osrm.exemplo', { buscar, esperaMaximaMs: 1500 });
      const pedidos = [0, 1, 2].map((i) => estradas({ ...jau, lat: -22.3 + i / 1000 }, bauru));
      await vi.advanceTimersByTimeAsync(900);
      expect(buscar).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(200);
      expect(buscar).toHaveBeenCalledTimes(2);
      expect((await Promise.all(pedidos)).map(Boolean)).toEqual([true, true, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['fora do ar', responder({}, 503)],
    ['resposta estranha', responder({ routes: [{}] })],
    ['sem conexão', vi.fn(async () => { throw new TypeError('falhou em https://osrm.exemplo/-49.06,-22.31'); })],
  ])('serviço com problema (%s): segue sem ruas, sem registrar a posição, e tenta de novo depois', async (_caso, buscar) => {
    const estradas = consultarEstradas('https://osrm.exemplo', { buscar: buscar as typeof fetch, intervaloMs: 0 });
    expect(await estradas(jau, bauru)).toBeNull();
    expect(registros.join()).toContain('consulta_de_ruas_falhou');
    expect(registros.join()).not.toMatch(/22\.3|49\.06/);
    await estradas(jau, bauru);
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it('sem rota possível não é uma falha', async () => {
    expect(await consultarEstradas('https://osrm.exemplo', { buscar: responder({ code: 'NoRoute' }, 400) })(jau, bauru)).toBeNull();
    expect(registros).toEqual([]);
  });
});

describe('expresso e econômico', () => {
  const resumo = (a: Cidade, b: Cidade, modalidade: 'expresso' | 'economico') => {
    const pernas = calcularRota(a, b, modalidade);
    return { modos: pernas.map((p) => p.modo), terminais: pernas.flatMap((p) => p.terminal?.nome ?? []), horas: simular(a, b, b, pernas, { modalidade }).horas };
  };

  it('o econômico troca o avião pelo navio e demora mais', () => {
    const [rapido, barato] = [resumo(lyon, bauru, 'expresso'), resumo(lyon, bauru, 'economico')];
    expect(rapido.modos).toContain('aviao');
    expect(barato.modos).toEqual(['caminhao', 'barco', 'caminhao']);
    expect(barato.terminais).toEqual(['Marselha (porto)', 'Santos (porto)']);
    expect(barato.horas).toBeGreaterThan(5 * rapido.horas);
  });

  it('o navio contorna os continentes, do porto de saída ao de chegada', () => {
    const navio = calcularRota(lyon, bauru, 'economico')[1]!;
    const km = acumular(navio.pontos!).at(-1)!;
    expect(km).toBeCloseTo(navio.km, -3);
    expect(navio.pontos![0]).toMatchObject({ lat: navio.de.lat, lon: navio.de.lon });
    expect(navio.pontos!.at(-1)).toMatchObject({ lat: navio.para.lat, lon: navio.para.lon });
    // Do Brasil para a França, é o mesmo caminho ao contrário.
    const volta = calcularRota(bauru, lyon, 'economico')[1]!;
    expect(volta.pontos).toEqual([...navio.pontos!].reverse());
  });

  it('de outro país, não pousa em aeroporto que só tem voos nacionais', () => {
    const [sp, rio] = [cidade('São Paulo', 'BR', -23.55, -46.63), cidade('Rio de Janeiro', 'BR', -22.91, -43.2)];
    for (const destino of [sp, rio]) {
      expect(resumo(lyon, destino, 'expresso').terminais.at(-1)).toMatch(/\((GRU|VCP|GIG)\)/);
      expect(resumo(destino, lyon, 'expresso').terminais[0]).toMatch(/\((GRU|VCP|GIG)\)/);
    }
  });

  it('perto, os dois vão de caminhão', () => {
    expect(resumo(jau, bauru, 'economico').modos).toEqual(['caminhao']);
  });

  it('acha saída para lugares sem estrada nem porto', () => {
    for (const p of [cidade('Iquitos', 'PE', -3.75, -73.25), cidade('Ulan Bator', 'MN', 47.91, 106.88), cidade('Nuuk', 'GL', 64.18, -51.72), cidade('Alice Springs', 'AU', -23.7, 133.88), cidade('Hanga Roa', 'CL', -27.15, -109.43)])
      expect(calcularRota(p, bauru, 'economico').length, p.nome).toBeGreaterThan(0);
  });
});

describe('eventos', () => {
  const postadoEm = new Date('2026-03-10T12:00:00Z');
  const { trechos, horas } = simular(lyon, bauru, bauru, calcularRota(lyon, bauru), { postadoEm });
  const eventos = trechos.flatMap((t) => t.eventos);

  it('estão em ordem, dentro do seu trecho, da postagem à entrega', () => {
    expect(eventos[0]).toMatchObject({ horas: 0, titulo: 'Postado no balcão', lugar: 'Lyon', fuso: 'Europe/Paris' });
    expect(eventos.at(-1)).toMatchObject({ horas, titulo: 'Entregue', lugar: 'Bauru', fuso: 'America/Sao_Paulo' });
    for (const t of trechos)
      for (const e of t.eventos) {
        expect(e.horas).toBeGreaterThanOrEqual(t.horasAntes - 1e-9);
        expect(e.horas).toBeLessThanOrEqual(t.horasAntes + t.horas + 1e-9);
      }
    eventos.slice(1).forEach((e, i) => expect(e.horas).toBeGreaterThanOrEqual(eventos[i]!.horas));
  });

  it('distinguem quem chegou de caminhão de quem pousou', () => {
    const titulos = trechos.filter((t) => t.parada === 'aeroporto').map((t) => t.eventos[0]!.titulo);
    expect(titulos[0]).toBe('Entregue no terminal de cargas');
    expect(titulos[1]).toBe('Pousou e foi descarregado');
  });

  it('só quem segue de avião embarca de novo', () => {
    const aeroportos = trechos.filter((t) => t.parada === 'aeroporto').map((t) => t.eventos.at(-1)!.titulo);
    expect(aeroportos.length).toBeGreaterThan(1);
    expect(aeroportos.pop()).toBe('Conferido e separado');
    for (const titulo of aeroportos) expect(titulo).toBe('Pronto para embarcar');
  });

  it('o carteiro só sai em horário de trabalho, no relógio do destino', () => {
    for (let h = 0; h < 24; h += 3) {
      const saida = simular(jau, pequim, pequim, calcularRota(jau, pequim), { postadoEm: new Date(postadoEm.getTime() + h * 3_600_000) });
      const momento = postadoEm.getTime() + (h + saida.trechos.at(-1)!.horasAntes) * 3_600_000;
      const local = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit' }).format(momento));
      expect(local).toBeGreaterThanOrEqual(8);
      expect(local).toBeLessThanOrEqual(15);
    }
  });

  it('com ruas, a entrega é o fim da mesma estrada', () => {
    const { km, horas, pontos, ruas } = lerEstrada(doOsrm, jau, bauru)!;
    const [perna] = calcularRota(jau, bauru);
    const s = simular(jau, bauru, bauru, [{ ...perna!, km, horas, pontos, ruas }]);
    const [caminhao, carteiro] = [s.trechos.find((t) => t.modo === 'caminhao')!, s.trechos.at(-1)!];
    expect(caminhao.km + carteiro.km).toBeCloseTo(52);
    expect(distanciaKm(decodificar(caminhao.caminho!).at(-1)!, decodificar(carteiro.caminho!)[0]!)).toBeLessThan(0.002);
    expect(caminhao.ruas!.map((r) => r.nome || r.sigla)).toEqual(['Rua das Flores', 'SP-225', 'Avenida Brasil']);
    expect(caminhao.ruas!.at(-1)!.ate).toBe(1);
    expect(carteiro.ruas!.map((r) => [r.nome, r.ate, r.kmh])).toEqual([['Avenida Brasil', 1, 5]]);
  });
});

describe('lugares do caminho', () => {
  it('sabe em que país ou mar está cada ponto', () => {
    expect(regiaoDe({ lat: 45.75, lon: 4.85 }).pais).toBe('FR');
    expect(regiaoDe({ lat: 35.5, lon: 18 })).toEqual({ pais: null, mar: 'Mar Mediterrâneo' });
    expect(regiaoDe({ lat: 0, lon: -25 }).mar).toBe('Oceano Atlântico');
    for (const p of [{ lat: 90, lon: 180 }, { lat: -90, lon: -180 }]) expect(() => regiaoDe(p)).not.toThrow();
  });

  it('as amostras vão de uma ponta à outra, mais juntas nas pontas', () => {
    const amostras = amostrar({ modo: 'caminhao', de: jau, para: { lat: -22.3, lon: -53 }, km: 450 });
    expect(amostras[0]!.fracao).toBe(0);
    expect(amostras.at(-1)!.fracao).toBe(1);
    amostras.slice(1).forEach((a, i) => expect(a.fracao).toBeGreaterThan(amostras[i]!.fracao));
    expect(amostras[1]!.fracao * 450).toBeLessThan(2);
    expect(amostras.length).toBeLessThan(40);
  });
});

/** Um quadro com uma camada por nome, no formato protobuf: campo 3 (camada) com o campo 1 (nome) e o 5 (tamanho). */
const quadroCom = (...nomes: string[]) =>
  Buffer.concat(nomes.map((nome) => {
    const camada = Buffer.concat([Buffer.from([0x78, 2]), Buffer.from([0x0a, nome.length]), Buffer.from(nome), Buffer.from([0x28, 0x80, 0x20])]);
    return Buffer.concat([Buffer.from([0x1a, camada.length]), camada]);
  }));

describe('mapa de ruas', () => {
  const INDICE = 'https://mapa.exemplo/planet';
  const servico = (quadro: Buffer, molde = 'https://mapa.exemplo/planet/2026/{z}/{x}/{y}.pbf') =>
    vi.fn(async (url: Parameters<typeof fetch>[0]) => new Response(url === INDICE ? JSON.stringify({ tiles: [molde] }) : new Uint8Array(quadro)));

  it('deixa só as camadas que o site desenha', () => {
    expect(filtrarCamadas(quadroCom('poi', 'water', 'housenumber', 'transportation'))).toEqual(quadroCom('water', 'transportation'));
    expect(filtrarCamadas(Buffer.alloc(0))).toEqual(Buffer.alloc(0));
    expect(() => filtrarCamadas(quadroCom('water').subarray(0, 8))).toThrow();
  });

  it('pergunta o endereço atual uma vez, guarda o quadro e junta pedidos iguais', async () => {
    const buscar = servico(gzipSync(quadroCom('water', 'poi')));
    const quadros = consultarQuadros(INDICE, { buscar });
    const [a, b] = await Promise.all([quadros({ z: 14, x: 1, y: 2 }), quadros({ z: 14, x: 1, y: 2 })]);
    expect(a).toEqual(b);
    await quadros({ z: 14, x: 1, y: 2 });
    expect(buscar.mock.calls.map(([url]) => url)).toEqual([INDICE, 'https://mapa.exemplo/planet/2026/14/1/2.pbf']);
  });

  it('esquece os menos usados quando a memória enche', async () => {
    const buscar = servico(quadroCom('water'));
    const quadros = consultarQuadros(INDICE, { buscar, memoria: 1 });
    await quadros({ z: 1, x: 0, y: 0 });
    await quadros({ z: 1, x: 0, y: 1 });
    await quadros({ z: 1, x: 0, y: 0 });
    expect(buscar).toHaveBeenCalledTimes(4);
  });

  it('não segue um endereço que aponte para outro servidor', async () => {
    const buscar = servico(quadroCom('water'), 'http://169.254.169.254/{z}/{x}/{y}');
    expect(await consultarQuadros(INDICE, { buscar })({ z: 1, x: 0, y: 0 })).toBeNull();
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(registros.join()).toContain('consulta_do_mapa_falhou');
  });
});

describe('pela API', () => {
  let banco: Banco;
  beforeAll(async () => {
    banco = await prepararBanco();
    await carregarLugares(banco);
  });
  beforeEach(() => limpar(banco));
  afterAll(() => banco.end());

  const estrada = (): Estrada => lerEstrada(doOsrm, jau, bauru)!;
  async function localizar(app: ReturnType<typeof appDeTeste>, dados: object) {
    const { agente } = await novoVisitante(app);
    const { body } = await agente.post('/api/codigos').expect(201);
    return agente.post('/api/viagens').send({ codigo: body.codigo, origem: 2, destino: { cidade: 1 }, ...dados });
  }

  it('a viagem traz ruas, lugares e eventos com o fuso de cada lugar', async () => {
    const { body } = await localizar(appDeTeste(banco, {}, { buscarEstrada: async () => estrada() }), {});
    const caminhao = body.trechos.find((t: { modo: string }) => t.modo === 'caminhao');
    expect(caminhao.ruas[0].nome).toBe('Rua das Flores');
    expect(caminhao.passagens.map((p: { cidade: string }) => p.cidade)).toEqual(['Jaú', 'Bauru']);
    expect(caminhao.passagens[0]).toMatchObject({ de: 0, estado: 'São Paulo', pais: 'BR', fuso: 'America/Sao_Paulo' });
    expect(Math.abs(Date.parse(body.postadoEm) - Date.now())).toBeLessThan(10_000);
    expect(body.trechos.at(-1).passagens).toHaveLength(1);
  });

  it('do alto e no mar, diz a cidade grande ou o nome do mar', async () => {
    const { body } = await localizar(appDeTeste(banco), { origem: 3 });
    const doVoo = body.trechos.filter((t: { modo: string }) => t.modo === 'aviao').flatMap((t: { passagens: object[] }) => t.passagens);
    expect(doVoo[0]).toMatchObject({ cidade: 'Paris' });
    expect(doVoo).toContainEqual(expect.objectContaining({ mar: 'Oceano Atlântico', fuso: expect.stringMatching(/^(UTC|Etc\/GMT)/) }));
    const { body: economica } = await localizar(appDeTeste(banco), { origem: 3, modalidade: 'economico' });
    expect(economica.modalidade).toBe('economico');
    expect(economica.trechos.some((t: { modo: string }) => t.modo === 'barco')).toBe(true);
    for (const p of economica.trechos.find((t: { modo: string }) => t.modo === 'barco').passagens) expect(p).toHaveProperty('mar');
  });

  it('recusa modalidade desconhecida', async () => {
    expect((await localizar(appDeTeste(banco), { modalidade: 'turbo' })).status).toBe(400);
  });

  it('o mapa de ruas exige login, confere o endereço, limita e avisa quando está fora do ar', async () => {
    const buscarQuadro = vi.fn(async () => gzipSync('desenho'));
    const app = appDeTeste(banco, { limites: { quadros: 9 } }, { buscarQuadro });
    await navegador(app).post('/api/mapa/quadros').send({ z: 1, x: 0, y: 0 }).expect(401);
    const { agente } = await novoVisitante(app);
    const res = await agente.post('/api/mapa/quadros').send({ z: 14, x: 5956, y: 9239 }).buffer().parse((r, pronto) => {
      const partes: Buffer[] = [];
      r.on('data', (d: Buffer) => partes.push(d)).on('end', () => pronto(null, Buffer.concat(partes)));
    });
    expect([res.status, res.headers['content-type'], String(res.body)]).toEqual([200, 'application/vnd.mapbox-vector-tile', 'desenho']);
    for (const ruim of [{}, { z: 15, x: 0, y: 0 }, { z: 1, x: 2, y: 0 }, { z: 1, x: -1, y: 0 }, { z: 1, x: 0.5, y: 0 }, { z: '1', x: 0, y: 0 }, { z: 1, x: 0, y: 0, url: 'http://mau' }])
      expect((await agente.post('/api/mapa/quadros').send(ruim)).status, JSON.stringify(ruim)).toBe(400);
    expect(buscarQuadro).toHaveBeenCalledTimes(1);
    await agente.post('/api/mapa/quadros').send({ z: 1, x: 0, y: 0 }).expect(200);
    await agente.post('/api/mapa/quadros').send({ z: 1, x: 0, y: 0 }).expect(429);
    // Posição nunca vai para os registros.
    expect(registros.join()).not.toMatch(/5956|9239/);

    const { agente: outro } = await novoVisitante(appDeTeste(banco));
    expect((await outro.post('/api/mapa/quadros').send({ z: 1, x: 0, y: 0 })).body).toEqual({ erro: 'O mapa de ruas não respondeu.' });
  });
});
