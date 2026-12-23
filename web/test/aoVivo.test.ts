import { describe, expect, it } from 'vitest';
import type { Passagem, Rua, Trecho, Viagem } from '../src/api';
import { agrupar, aoVivo, contarLugares, nomeDaRua } from '../src/mapa/aoVivo';
import { lugar, percursoDe, pontoEm } from '../src/mapa/percurso';
import { pedacosDaTela } from '../src/mapa/ruas';
import { duracao, quando } from '../src/quando';

const lyon = { lat: 45.75, lon: 4.85 }, recife = { lat: -8.05, lon: -34.88 };
const cidade = (de: number, nome: string, estado: string | null, pais: string, fuso = 'UTC'): Passagem => ({ de, cidade: nome, estado, pais, fuso, lat: 0, lon: 0 });
const mar = (de: number, nome: string): Passagem => ({ de, mar: nome, fuso: 'Etc/GMT+2' });
const rua = (ate: number, nome: string, kmh: number, sigla?: string): Rua => ({ ate, nome, kmh, sigla, curva: 'reto' }) as unknown as Rua;
const trecho = (dados: Partial<Trecho>) => ({ modo: 'aviao', de: lyon, para: recife, km: 7000, inicio: 0, fim: 100, horasAntes: 10, horas: 9, passagens: [], eventos: [{ horas: 10, titulo: 'Decolou', lugar: 'Lyon', fuso: 'Europe/Paris' }], ...dados }) as Trecho;
const em = (t: Trecho, tempo: number) => aoVivo({ trechos: [t] }, tempo);

describe('dados ao vivo', () => {
  it('o avião sobe, segue no alto e desce', () => {
    const voo = trecho({});
    const alturas = Array.from({ length: 101 }, (_, t) => em(voo, t).altitude!);
    expect([alturas[0], alturas[50], alturas[100]]).toEqual([0, 11_000, 0]);
    alturas.slice(1, 51).forEach((a, i) => expect(a).toBeGreaterThanOrEqual(alturas[i]!));
    expect(em(voo, 0).kmh).toBe(270);
    expect(em(voo, 50).kmh).toBe(850);
  });

  it('um voo curto não chega à altitude de cruzeiro', () => {
    expect(em(trecho({ km: 200 }), 50).altitude).toBeLessThan(6000);
  });

  it('mostra a rua, a próxima e a cidade do instante', () => {
    const passagens = [cidade(0, 'Lyon', 'Ródano', 'FR', 'Europe/Paris'), cidade(0.8, 'Bron', 'Ródano', 'FR', 'Europe/Paris')];
    const t = trecho({ modo: 'caminhao', km: 30, passagens, ruas: [rua(0.3, 'Rue A', 30), rua(0.7, '', 90, 'A 43'), rua(1, 'Rue B', 20)] });
    expect(em(t, 0)).toMatchObject({ kmh: 30, rua: { nome: 'Rue A' }, proximaRua: { sigla: 'A 43' }, passagem: { cidade: 'Lyon' } });
    const fim = em(t, 100);
    expect(fim).toMatchObject({ kmh: 20, rua: { nome: 'Rue B' }, passagem: { cidade: 'Bron' }, horas: 19 });
    expect(fim.proximaRua).toBeUndefined();
  });

  it('sem ruas, ainda diz a velocidade e o lugar', () => {
    const t = trecho({ modo: 'caminhao', km: 30, passagens: [cidade(0, 'Lyon', null, 'FR')] });
    expect(em(t, 50)).toMatchObject({ kmh: 60, passagem: { cidade: 'Lyon' }, rua: undefined });
    expect(em(trecho({ modo: 'parado', km: 0 }), 50)).toMatchObject({ kmh: 0, fuso: 'Europe/Paris', horas: 14.5 });
  });

  it('não repete a sigla no nome e explica a rua sem nome', () => {
    expect([rua(1, 'Rue A', 30), rua(1, '', 90, 'A 43'), rua(1, '', 20), rua(1, '', 80)].map(nomeDaRua)).toEqual(['Rue A', '', 'Rua sem nome', 'Estrada sem nome']);
  });
});

describe('lugares da viagem', () => {
  const passagens = [cidade(0, 'Lyon', 'Ródano', 'FR'), cidade(0.1, 'Bron', 'Ródano', 'FR'), cidade(0.2, 'Lyon', 'Ródano', 'FR'), mar(0.3, 'Oceano Atlântico'), cidade(0.9, 'Recife', 'Pernambuco', 'BR')];

  it('agrupa por país e estado, na ordem, sem repetir a cidade', () => {
    expect(agrupar(passagens).map((g) => [g.pais, g.estado, g.lugares.map((l) => l.nome)])).toEqual([
      ['FR', 'Ródano', ['Lyon', 'Bron']],
      [null, null, ['Oceano Atlântico']],
      ['BR', 'Pernambuco', ['Recife']],
    ]);
  });

  it('conta cada país, estado e cidade uma vez, e não conta o mar', () => {
    const origem = { nome: 'Lyon', estado: 'Ródano', pais: 'FR' }, destino = { cidade: { nome: 'Recife', estado: 'Pernambuco', pais: 'BR' } };
    expect(contarLugares({ trechos: [trecho({ passagens })], origem, destino } as unknown as Viagem)).toEqual({ paises: 2, estados: 2, cidades: 3 });
  });
});

describe('datas e durações', () => {
  it('usa o relógio de cada lugar', () => {
    const viagem = { postadoEm: '2026-12-31T22:30:00.000Z' };
    expect(quando(viagem, 0, 'America/Sao_Paulo')).toBe('31/12 às 19:30');
    expect(quando(viagem, 1.5, 'Europe/Paris')).toBe('01/01 às 01:00');
    expect(quando(viagem, 1.5, 'UTC')).toBe('01/01 às 00:00');
  });

  it('escreve horas e dias', () => {
    expect([0.2, 3, 24, 29, 53, 48].map(duracao)).toEqual(['1 h', '3 h', '1 dia', '1 dia e 5 h', '2 dias e 5 h', '2 dias']);
  });
});

describe('caminho no mapa', () => {
  it('sem ruas, o caminhão vai em linha reta de uma ponta à outra', () => {
    const p = percursoDe(trecho({ modo: 'caminhao', km: 30, para: { lat: 45.9, lon: 5.1 } }));
    expect(pontoEm(p, 0).lugar[0]).toBeCloseTo(lugar(lyon)[0]);
    expect(pontoEm(p, p.total).lugar[0]).toBeCloseTo(5.1);
  });

  it('pede só os pedaços do mapa que aparecem, com mais detalhe de perto', () => {
    const quadro = { centro: [4.85, 45.75] as [number, number], raioKm: 1 };
    const perto = pedacosDaTela(quadro, 400, 700, 450);
    expect(perto[0]!.z).toBe(14);
    expect(perto.length).toBeLessThan(20);
    expect(pedacosDaTela(quadro, 10, 700, 450)[0]!.z).toBeLessThan(14);
    // De longe, ou perto dos polos, não há ruas.
    expect(pedacosDaTela(quadro, 0.1, 700, 450)).toEqual([]);
    expect(pedacosDaTela({ ...quadro, centro: [0, 85] }, 400, 700, 450)).toEqual([]);
    // Na linha de data, o vizinho é o primeiro pedaço do outro lado.
    for (const { x, z } of pedacosDaTela({ ...quadro, centro: [179.999, 0] }, 400, 700, 450)) expect(x >= 0 && x < 2 ** z).toBe(true);
  });
});
