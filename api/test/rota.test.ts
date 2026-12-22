import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Cidade } from '../src/modules/lugares/repositorio.js';
import { normalizar } from '../src/modules/lugares/texto.js';
import { arco, distanciaKm, emTerra, maiorTravessiaKm } from '../src/modules/viagens/geografia.js';
import { calcularRota } from '../src/modules/viagens/rota.js';
import { DURACAO, simular } from '../src/modules/viagens/simulacao.js';

const cidade = (nome: string, pais: string, lat: number, lon: number): Cidade => ({ id: 1, nome, pais, estado: null, lat, lon, fuso: 'UTC' });
const bauru = cidade('Bauru', 'BR', -22.31, -49.06);
const jau = cidade('Jaú', 'BR', -22.3, -48.56);
const paris = cidade('Paris', 'FR', 48.85, 2.35);
const londres = cidade('Londres', 'GB', 51.51, -0.13);
const barcelona = cidade('Barcelona', 'ES', 41.39, 2.16);
const palma = cidade('Palma de Maiorca', 'ES', 39.57, 2.65);
const noronha = cidade('Fernando de Noronha', 'BR', -3.84, -32.42);
const modos = (a: Cidade, b: Cidade) => calcularRota(a, b).map((p) => p.modo);

describe('geografia', () => {
  it('calcula a distância pela superfície da Terra', () => {
    expect(distanciaKm(paris, londres)).toBeCloseTo(344, -1);
    expect(distanciaKm(bauru, bauru)).toBe(0);
    expect(distanciaKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111, 0);
    expect(distanciaKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(20015, 0);
  });

  it('caminha pelo arco, da origem ao destino', () => {
    const total = distanciaKm(paris, bauru);
    for (const f of [0, 0.25, 0.5, 1]) expect(distanciaKm(paris, arco(paris, bauru)(f))).toBeCloseTo(total * f, 3);
    expect(arco(bauru, bauru)(0.5)).toMatchObject({ lat: bauru.lat, lon: bauru.lon });
  });

  it('sabe onde é terra e onde é mar', () => {
    for (const p of [bauru, paris, { lat: -89.9, lon: 0 }]) expect(emTerra(p)).toBe(true);
    for (const p of [{ lat: -20, lon: -30 }, { lat: 40, lon: -40 }, { lat: 90, lon: 180 }]) expect(emTerra(p)).toBe(false);
    expect(maiorTravessiaKm(jau, bauru)).toBe(0);
    expect(maiorTravessiaKm(barcelona, palma)).toBeGreaterThan(100);
  });
});

describe('rota', () => {
  it('escolhe o transporte conforme a distância e o mar', () => {
    expect(modos(jau, bauru)).toEqual(['caminhao']);
    expect(modos(paris, bauru)).toEqual(['caminhao', 'aviao', 'caminhao']);
    expect(modos(barcelona, palma)).toContain('aviao');
    expect(modos(noronha, bauru)[0]).toBe('barco');
  });

  it('faz escala quando não há voo direto', () => {
    const papeete = cidade('Papeete', 'PF', -17.54, -149.57);
    expect(modos(papeete, bauru).filter((m) => m === 'aviao').length).toBeGreaterThan(1);
  });

  it('chega a partir de qualquer aeroporto do mundo, sem pular nenhum trecho', () => {
    const aeroportos = JSON.parse(readFileSync(new URL('../dados/aeroportos.json', import.meta.url), 'utf8')) as [string, string, string, number, number][];
    for (const [iata, , , lat, lon] of aeroportos) {
      const origem = { lat: lat + 0.05, lon };
      const pernas = calcularRota(origem, bauru);
      expect(pernas[0]!.de, iata).toEqual(origem);
      expect(pernas.at(-1)!.para, iata).toEqual(bauru);
      for (let i = 1; i < pernas.length; i++) expect(pernas[i]!.de).toBe(pernas[i - 1]!.para);
    }
  });
});

describe('simulação', () => {
  it.each([
    ['por estrada', jau, bauru],
    ['de avião', paris, bauru],
    ['de barco', noronha, bauru],
    ['a poucos quilômetros', bauru, { ...bauru, lat: -22.28 }],
    ['até um aeroporto', paris, cidade('Guarulhos', 'BR', -23.4313, -46.47)],
  ])('ocupa os 2 minutos sem buracos, com a entrega no fim: %s', (_nome, origem, destino) => {
    const { trechos } = simular(origem, destino, destino, calcularRota(origem, destino));
    expect(trechos[0]).toMatchObject({ inicio: 0, horasAntes: 0, titulo: 'Postado' });
    expect(trechos.at(-1)).toMatchObject({ modo: 'carteiro', fim: DURACAO });
    expect(distanciaKm(trechos.at(-1)!.para, destino)).toBe(0);
    for (const [i, t] of trechos.entries()) {
      expect(t.fim).toBeGreaterThan(t.inicio);
      expect(t.de).toEqual({ lat: expect.any(Number), lon: expect.any(Number) });
      expect(Number.isFinite(t.de.lat + t.de.lon)).toBe(true);
      if (i) {
        expect(t.inicio).toBe(trechos[i - 1]!.fim);
        expect(distanciaKm(t.de, trechos[i - 1]!.para)).toBeLessThan(0.001);
      }
    }
  });

  it('passa na alfândega uma vez, e só em viagem internacional', () => {
    const alfandegas = (a: Cidade, b: Cidade) => simular(a, b, b, calcularRota(a, b)).trechos.filter((t) => t.titulo === 'Na alfândega').length;
    expect(alfandegas(paris, bauru)).toBe(1);
    expect(alfandegas(jau, bauru)).toBe(0);
    expect(alfandegas(cidade('Foz do Iguaçu', 'BR', -25.55, -54.59), cidade('Assunção', 'PY', -25.28, -57.63))).toBe(1);
  });
});

describe('dados gerados', () => {
  const linhas = gunzipSync(readFileSync(new URL('../dados/lugares.tsv.gz', import.meta.url))).toString().split('\n').map((l) => l.split('\t'));

  it('toda cidade tem posição válida, e o estado dela existe', () => {
    const estados = new Set(linhas.filter((l) => l[0] === 'E').map((l) => `${l[1]}.${l[2]}`));
    const cidades = linhas.filter((l) => l[0] === 'C');
    expect(cidades.length).toBeGreaterThan(150_000);
    const erradas = cidades.filter(
      ([, , pais, estado, nome, lat, lon]) => !nome || (estado && !estados.has(`${pais}.${estado}`)) || !(Math.abs(+lat!) <= 90) || !(Math.abs(+lon!) <= 180),
    );
    expect(erradas).toEqual([]);
  });

  it('o gerador em Python e a busca em TypeScript normalizam igual', () => {
    const diferentes = linhas.filter((l) => l[0] === 'C' && normalizar(l[4]!).length > 1 && !l[8]!.split('|').includes(normalizar(l[4]!)));
    expect(diferentes.map((l) => l[4])).toEqual([]);
  });
});
