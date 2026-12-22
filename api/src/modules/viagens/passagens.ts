import type { Executor } from '../../shared/banco.js';
import { vizinhasDosPontos, type Vizinha } from '../lugares/repositorio.js';
import { escolherCidade } from '../lugares/servico.js';
import { acumular, decodificar } from './caminho.js';
import { arco, distanciaKm, emTerra, regiaoDe, type Ponto } from './geografia.js';
import type { Trecho } from './simulacao.js';

/** Um lugar por onde o pacote passa. Vale até a passagem seguinte. */
export type Passagem = {
  /** Em que fração do trecho (de 0 a 1) ela começa. */
  de: number;
  fuso: string;
} & ({ mar: string } | (Ponto & { cidade: string; estado: string | null; pais: string }));

/** Fração do trecho e o ponto dela. */
type Amostra = Ponto & { fracao: number };

/** Perto das pontas a viagem anda devagar e o mapa está perto: as amostras ficam mais juntas. */
const ESPACO: Record<'caminhao' | 'aviao' | 'barco' | 'carteiro', { primeira: number; cresce: number; maximo: number }> = {
  caminhao: { primeira: 1, cresce: 1.4, maximo: 60 },
  carteiro: { primeira: 1, cresce: 1, maximo: 1 },
  aviao: { primeira: 12, cresce: 1.7, maximo: 450 },
  barco: { primeira: 20, cresce: 1.4, maximo: 40 },
};

export function amostrar(trecho: Pick<Trecho, 'modo' | 'de' | 'para' | 'km' | 'caminho'>): Amostra[] {
  if (trecho.modo === 'parado') return [];
  const { primeira, cresce, maximo } = ESPACO[trecho.modo];
  const pontos = trecho.caminho ? decodificar(trecho.caminho) : [trecho.de, trecho.para];
  const km = acumular(pontos);
  const total = km.at(-1)!;
  const metade: number[] = [0];
  for (let passo = primeira, aqui = passo; aqui < total / 2; aqui += passo) {
    metade.push(aqui);
    passo = Math.min(maximo, passo * cresce);
  }
  let i = 1;
  return [...metade, ...metade.map((d) => total - d).reverse()].map((d) => {
    while (i < pontos.length - 1 && km[i]! < d) i++;
    const passo = km[i]! - km[i - 1]!;
    return { fracao: total ? d / total : 0, ...arco(pontos[i - 1]!, pontos[i]!)(passo ? (d - km[i - 1]!) / passo : 0) };
  });
}

const PERTO_DO_AVIAO_KM = 150;

/** Do alto, a referência é uma cidade conhecida do país lá embaixo, e não a vila mais próxima. */
function escolherDoAlto(ponto: Ponto, pais: string | null, vizinhas: Vizinha[]): Vizinha {
  const noPais = vizinhas.filter((c) => c.pais === pais);
  const candidatas = (noPais.length ? noPais : vizinhas).map((cidade) => ({ cidade, km: distanciaKm(ponto, cidade) }));
  const conhecidas = candidatas.filter((c) => c.cidade.populacao >= 100_000 && c.km <= PERTO_DO_AVIAO_KM);
  const nota = ({ cidade, km }: (typeof candidatas)[number]) => Math.sqrt(cidade.populacao) / (km + 30);
  return (conhecidas.length ? conhecidas.reduce((a, b) => (nota(b) > nota(a) ? b : a)) : candidatas.reduce((a, b) => (b.km < a.km ? b : a))).cidade;
}

/** No mar, cada 15 graus de longitude são uma hora. O sinal da IANA é invertido: "Etc/GMT+3" é UTC-3. */
function fusoNoMar({ lon }: Ponto): string {
  const horas = Math.round(lon / 15);
  return horas ? `Etc/GMT${horas < 0 ? '+' : '-'}${Math.abs(horas)}` : 'UTC';
}

const chaveDe = (p: Passagem) => ('mar' in p ? p.mar : `${p.cidade}|${p.estado}|${p.pais}`);
const arredondar = (v: number, casas: number) => Math.round(v * 10 ** casas) / 10 ** casas;

/** Cidades, estados, países e mares de cada trecho, na ordem em que aparecem. */
export async function listarPassagens(db: Executor, trechos: Trecho[]): Promise<Passagem[][]> {
  const amostras = trechos.map((t) => amostrar(t).map((ponto) => ({ ponto, modo: t.modo, regiao: regiaoDe(ponto) })));
  // Sobre o mar aberto não há cidade para procurar.
  const noMar = ({ ponto, modo, regiao }: (typeof amostras)[number][number]) =>
    regiao.mar !== null && (modo === 'barco' || (modo === 'aviao' && !emTerra(ponto)));
  const emVoo = amostras.flat().filter((a) => a.modo === 'aviao' && !noMar(a));
  const noChao = amostras.flat().filter((a) => (a.modo === 'caminhao' || a.modo === 'carteiro') && !noMar(a));
  const [doAlto, doChao] = await Promise.all([
    vizinhasDosPontos(db, emVoo.map((a) => a.ponto), { quaisquer: 4, grandes: 6 }),
    vizinhasDosPontos(db, noChao.map((a) => a.ponto), { quaisquer: 12, grandes: 3 }),
  ]);
  const vizinhas = new Map([...emVoo.map((a, i) => [a, doAlto[i]!] as const), ...noChao.map((a, i) => [a, doChao[i]!] as const)]);

  return amostras.map((doTrecho) => {
    const passagens: Passagem[] = [];
    for (const amostra of doTrecho) {
      const { ponto, modo, regiao } = amostra;
      const candidatas = vizinhas.get(amostra);
      const de = arredondar(ponto.fracao, 5);
      let nova: Passagem | undefined;
      if (candidatas?.length) {
        const c = modo === 'aviao' ? escolherDoAlto(ponto, regiao.pais, candidatas) : escolherCidade(ponto, candidatas);
        nova = { de, cidade: c.nome, estado: c.estado, pais: c.pais, fuso: c.fuso, lat: c.lat, lon: c.lon };
      } else if (regiao.mar) nova = { de, mar: regiao.mar, fuso: fusoNoMar(ponto) };
      // Num canal ou na costa, sem nome de mar no mapa, continua valendo o anterior.
      if (!nova) continue;
      const antes = passagens.at(-1);
      if (antes && chaveDe(antes) === chaveDe(nova)) continue;
      // Na divisa, a estrada entra e sai da vizinha: ficar piscando entre as duas não informa nada.
      const penultima = passagens.at(-2);
      if (penultima && !('mar' in nova) && !('mar' in antes!) && chaveDe(penultima) === chaveDe(nova)) {
        passagens.pop();
        continue;
      }
      passagens.push(nova);
    }
    return passagens;
  });
}
