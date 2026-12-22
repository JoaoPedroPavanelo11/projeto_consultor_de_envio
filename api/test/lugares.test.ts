import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cidadeDoPonto } from '../src/modules/lugares/servico.js';
import type { Banco } from '../src/shared/banco.js';
import { registrar } from '../src/shared/registro.js';
import { appDeTeste, carregarLugares, limpar, LUGARES, navegador, novoVisitante, prepararBanco, type App } from './apoio.js';

let banco: Banco;
let app: App;

beforeAll(async () => {
  banco = await prepararBanco();
  await carregarLugares(banco);
  app = appDeTeste(banco);
});
beforeEach(() => limpar(banco));
afterAll(() => banco.end());

describe('importação', () => {
  it('não repete o que já carregou e troca tudo quando o arquivo muda', async () => {
    expect(await carregarLugares(banco)).toBe(false);
    expect(await carregarLugares(banco, LUGARES.slice(0, 5))).toBe(true);
    expect((await banco.query('SELECT nome FROM cidades ORDER BY id')).rows).toEqual([{ nome: 'Bauru' }, { nome: 'Jaú' }]);
    // Várias cópias ao mesmo tempo: só uma carrega.
    const resultados = await Promise.all([carregarLugares(banco), carregarLugares(banco), carregarLugares(banco)]);
    expect(resultados.filter(Boolean)).toHaveLength(1);
  });
});

describe('busca de cidades', () => {
  const buscar = async (dados: object) => {
    const { agente } = await novoVisitante(app);
    const { body } = await agente.post('/api/lugares/cidades').send(dados).expect(200);
    return body.cidades.map((c: { nome: string }) => c.nome);
  };

  it('exige login', async () => {
    await navegador(app).get('/api/lugares/paises').expect(401);
    await navegador(app).post('/api/lugares/cidades').send({ pais: 'BR' }).expect(401);
  });

  it('lista países e estados', async () => {
    const { agente } = await novoVisitante(app);
    expect((await agente.get('/api/lugares/paises')).body).toEqual({ paises: ['BR', 'FJ', 'FR', 'GB', 'WS'] });
    expect((await agente.get('/api/lugares/paises/BR/estados')).body).toEqual({ estados: [{ codigo: '27', nome: 'São Paulo' }] });
    await agente.get('/api/lugares/paises/brasil/estados').expect(400);
  });

  it('ignora acentos e maiúsculas, e aceita o nome em outra língua', async () => {
    expect(await buscar({ pais: 'BR', texto: 'JAU' })).toEqual(['Jaú']);
    expect(await buscar({ pais: 'BR', texto: ' jaú ' })).toEqual(['Jaú']);
    expect(await buscar({ pais: 'GB', texto: 'london' })).toEqual(['Londres']);
  });

  it('põe as maiores primeiro e filtra pelo estado', async () => {
    expect(await buscar({ pais: 'FR', texto: 'pari' })).toEqual(['Paris', 'Parigné']);
    expect(await buscar({ pais: 'FR', estado: '11', texto: 'pari' })).toEqual(['Paris']);
    expect(await buscar({ pais: 'BR' })).toEqual(['São Paulo', 'Bauru', 'Taboão da Serra', 'Jaú']);
  });

  it('não trata % e _ como curingas nem devolve lista sem relação', async () => {
    expect(await buscar({ pais: 'BR', texto: '%' })).toEqual([]);
    expect(await buscar({ pais: 'BR', texto: 'b_uru' })).toEqual([]);
    expect(await buscar({ pais: 'BR', texto: '東京' })).toEqual([]);
  });

  it('acha a cidade mais próxima, inclusive do outro lado da linha de data', async () => {
    expect((await cidadeDoPonto(banco, { lat: -22.33, lon: -49.0 })).nome).toBe('Bauru');
    expect((await cidadeDoPonto(banco, { lat: -16.4, lon: -179.9 })).nome).toBe('Lambasa');
  });

  it('nas metrópoles, considera o tamanho da cidade', async () => {
    const santoAmaro = { lat: -23.65, lon: -46.71 }, centroDeTaboao = { lat: -23.605, lon: -46.755 };
    expect((await cidadeDoPonto(banco, santoAmaro)).nome).toBe('São Paulo');
    expect((await cidadeDoPonto(banco, centroDeTaboao)).nome).toBe('Taboão da Serra');
  });
});

describe('localizar', () => {
  const emBauru = { lat: -22.314789, lon: -49.060612 };

  async function comCodigo() {
    const { agente } = await novoVisitante(app);
    const { body } = await agente.post('/api/codigos').expect(201);
    return { agente, codigo: body.codigo as string };
  }

  it('calcula a viagem de Paris até a localização de quem pediu', async () => {
    const { agente, codigo } = await comCodigo();
    const { body } = await agente.post('/api/viagens').send({ codigo, origem: 3, destino: emBauru }).expect(200);
    expect(body).toMatchObject({ codigo, duracao: 120, origem: { nome: 'Paris', estado: 'Île-de-France' }, destino: { lat: -22.31, lon: -49.06, cidade: { nome: 'Bauru' } } });
    expect(body.trechos.at(-1)).toMatchObject({ modo: 'carteiro', fim: 120 });
    expect(body.arredores).toContainEqual({ nome: 'Jaú', lat: -22.2964, lon: -48.5578 });
  });

  it('aceita a cidade digitada, quando não há localização', async () => {
    const { agente, codigo } = await comCodigo();
    const { body } = await agente.post('/api/viagens').send({ codigo, origem: 3, destino: { cidade: 2 } }).expect(200);
    expect(body.destino.cidade.nome).toBe('Jaú');
  });

  it('aceita o código colado com espaços e em minúsculas', async () => {
    const { agente, codigo } = await comCodigo();
    const colado = ` ${codigo.slice(0, 4)} ${codigo.slice(4, 8)}-${codigo.slice(8)} `.toLowerCase();
    await agente.post('/api/viagens').send({ codigo: colado, origem: 3, destino: emBauru }).expect(200);
  });

  it('código de outra pessoa e código inexistente têm a mesma resposta', async () => {
    const { codigo } = await comCodigo();
    const { agente } = await novoVisitante(app);
    const deOutro = await agente.post('/api/viagens').send({ codigo, origem: 3, destino: emBauru });
    const inexistente = await agente.post('/api/viagens').send({ codigo: 'AAAAAAAAAAAA', origem: 3, destino: emBauru });
    expect([deOutro.status, deOutro.body]).toEqual([404, { erro: 'Código não encontrado.' }]);
    expect([inexistente.status, inexistente.body]).toEqual([deOutro.status, deOutro.body]);
  });

  it('recusa origem inexistente, origem igual ao destino e localização inválida', async () => {
    const { agente, codigo } = await comCodigo();
    const enviar = (dados: object) => agente.post('/api/viagens').send({ codigo, origem: 3, destino: emBauru, ...dados });
    expect((await enviar({ origem: 999 })).status).toBe(400);
    expect((await enviar({ origem: 1 })).body.erro).toMatch(/outra origem/);
    for (const destino of [undefined, {}, { lat: 91, lon: 0 }, { lat: '1', lon: 2 }, { lat: 1 }, { cidade: 1, lat: 1, lon: 1 }])
      expect((await enviar({ destino })).status, JSON.stringify(destino)).toBe(400);
  });

  it('nunca registra o código nem a localização, e limita por usuário', async () => {
    const escrito: string[] = [];
    registrar.emTeste = (linha) => escrito.push(linha);
    try {
      const restrito = appDeTeste(banco, { limites: { viagens: 2 } });
      const { agente } = await novoVisitante(restrito);
      const { body } = await agente.post('/api/codigos');
      const enviar = (destino: object) => agente.post('/api/viagens').send({ codigo: body.codigo, origem: 3, destino });
      expect((await enviar(emBauru)).status).toBe(200);
      expect((await enviar({ lat: 91, lon: -49.060612 })).status).toBe(400);
      expect((await enviar(emBauru)).status).toBe(429);
      const tudo = escrito.join('\n');
      expect(tudo).toContain('limite_excedido');
      for (const segredo of [body.codigo, '49.06', '22.31']) expect(tudo).not.toContain(segredo);
    } finally {
      registrar.emTeste = undefined;
    }
  });
});
