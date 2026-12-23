import { geoDistance } from 'd3-geo';
import { describe, expect, it } from 'vitest';
import type { Trecho, Viagem } from '../src/api';
import { indiceDoTrecho, kmRestantes, posicao, seguir, visaoGeral } from '../src/mapa/camera';
import exemplo from '../src/mapa/exemplo.json';
import { decodificar, lugar, percursoDe, TERRA_KM } from '../src/mapa/percurso';

const viagem = exemplo as Viagem;
const km = (a: [number, number], b: [number, number]) => geoDistance(a, b) * TERRA_KM;
const instantes = Array.from({ length: viagem.duracao * 60 + 1 }, (_, i) => i / 60);

describe('câmera do mapa', () => {
  it('começa na origem e termina no destino', () => {
    expect(km(posicao(viagem, 0).lugar, lugar(viagem.origem))).toBeLessThan(0.1);
    expect(km(posicao(viagem, viagem.duracao).lugar, lugar(viagem.destino))).toBeLessThan(0.1);
    expect(kmRestantes(viagem, 0)).toBeCloseTo(viagem.trechos.reduce((s, t) => s + t.km, 0));
    expect(kmRestantes(viagem, viagem.duracao)).toBe(0);
  });

  it('o carteiro nunca volta nem salta entre dois quadros', () => {
    let antes = posicao(viagem, 0), faltava = kmRestantes(viagem, 0);
    for (const t of instantes) {
      const agora = posicao(viagem, t);
      const maximo = (viagem.trechos[agora.indice]!.km + viagem.trechos[antes.indice]!.km) / 60 + 0.1;
      expect(km(antes.lugar, agora.lugar)).toBeLessThan(maximo);
      expect(kmRestantes(viagem, t)).toBeLessThanOrEqual(faltava + 1e-6);
      [antes, faltava] = [agora, kmRestantes(viagem, t)];
    }
  });

  it('o zoom muda aos poucos: longe no meio do voo, perto na rua', () => {
    let antes = seguir(viagem, 0).raioKm;
    for (const t of instantes) {
      const { raioKm } = seguir(viagem, t);
      expect(Math.abs(Math.log(raioKm / antes)), `em ${t} s`).toBeLessThan(0.12);
      antes = raioKm;
    }
    const voo = viagem.trechos.reduce((a, b) => (b.km > a.km ? b : a));
    expect(seguir(viagem, (voo.inicio + voo.fim) / 2).raioKm).toBeGreaterThan(500);
    expect(seguir(viagem, viagem.duracao).raioKm).toBeLessThan(2);
  });

  it('a visão geral mostra todos os pontos, também numa rota que dá meia volta no mundo', () => {
    const [osaka, anchorage, jundiai] = [{ lat: 34.69, lon: 135.5 }, { lat: 61.17, lon: -149.99 }, { lat: -23.19, lon: -46.9 }];
    const trecho = (de: typeof osaka, para: typeof osaka, distancia: number) => ({ modo: 'aviao', de, para, km: distancia }) as Trecho;
    const longa = { trechos: [trecho(osaka, anchorage, 5867), trecho(anchorage, jundiai, 12919)] } as Viagem;
    for (const v of [viagem, longa]) {
      const { centro, raioKm } = visaoGeral(v);
      for (const t of v.trechos) for (const p of [t.de, t.para]) expect(km(lugar(p), centro)).toBeLessThanOrEqual(raioKm);
    }
  });

  it('acha o trecho de cada instante', () => {
    viagem.trechos.forEach((t, i) => expect(indiceDoTrecho(viagem.trechos, t.inicio + 0.01)).toBe(i));
    expect(indiceDoTrecho(viagem.trechos, viagem.duracao)).toBe(viagem.trechos.length - 1);
  });
});
