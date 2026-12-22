import type { Executor } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import { pertenceAoUsuario } from '../codigos/repositorio.js';
import { cidadePorId, maioresPerto, type Cidade } from '../lugares/repositorio.js';
import { cidadeDoPonto } from '../lugares/servico.js';
import type { BuscarEstrada } from './estradas.js';
import { distanciaKm, type Ponto } from './geografia.js';
import { listarPassagens, type Passagem } from './passagens.js';
import { calcularRota, type Modalidade, type Perna } from './rota.js';
import { simular, type Simulacao, type Trecho } from './simulacao.js';

const DISTANCIA_MINIMA_KM = 2;
const CIDADES_EM_VOLTA = 12;

export type Pedido = { codigo: string; origem: number; destino: { cidade: number } | Ponto; modalidade: Modalidade };
export type Viagem = Omit<Simulacao, 'trechos'> & {
  trechos: (Trecho & { passagens: Passagem[] })[];
  codigo: string;
  modalidade: Modalidade;
  /** A viagem começa agora: as horas dos eventos contam a partir daqui. */
  postadoEm: string;
  origem: Cidade;
  destino: Ponto & { cidade: Cidade };
  /** Cidades conhecidas em volta das duas pontas, para o mapa. */
  arredores: (Ponto & { nome: string })[];
};

/** 2 casas decimais são cerca de 1 km: dá para desenhar o mapa, não para achar a casa. */
const arredondar = ({ lat, lon }: Ponto): Ponto => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });

/** A menos disso, a porta é a própria rua onde a rota termina; mais longe, o carteiro sai da rua e segue em linha reta. */
const PORTA_NA_RUA_KM = 1;

/** Troca a linha reta das pernas de caminhão pelas ruas de verdade, quando dá para consultá-las. */
async function porRuas(pernas: Perna[], buscarEstrada: BuscarEstrada): Promise<Perna[]> {
  return Promise.all(
    pernas.map(async (perna, i): Promise<Perna> => {
      const estrada = perna.modo === 'caminhao' ? await buscarEstrada(perna.de, perna.para) : null;
      if (!estrada) return perna;
      const { km, horas, pontos, ruas } = estrada;
      const naRua = i === pernas.length - 1 && distanciaKm(pontos.at(-1)!, perna.para) <= PORTA_NA_RUA_KM;
      return { ...perna, km, horas, ruas, pontos: [perna.de, ...pontos, ...(naRua ? [] : [perna.para])] };
    }),
  );
}

type Dependencias = { banco: Executor; buscarEstrada: BuscarEstrada };

/** Calcula e devolve. Nada daqui é gravado: a localização só existe durante o pedido. */
export async function localizar({ banco: db, buscarEstrada }: Dependencias, usuarioId: string, { codigo, origem: origemId, destino, modalidade }: Pedido): Promise<Viagem> {
  // Código de outra pessoa e código inexistente recebem a mesma resposta.
  if (!(await pertenceAoUsuario(db, codigo, usuarioId))) throw new ErroHttp(404, 'Código não encontrado.');

  const origem = await cidadePorId(db, origemId);
  if (!origem) throw new ErroHttp(400, 'Escolha a cidade de origem na lista.');

  let ponto: Ponto, cidade: Cidade;
  if ('cidade' in destino) {
    const escolhida = await cidadePorId(db, destino.cidade);
    if (!escolhida) throw new ErroHttp(400, 'Escolha a sua cidade na lista.');
    ponto = arredondar(escolhida);
    cidade = escolhida;
  } else {
    ponto = arredondar(destino);
    cidade = await cidadeDoPonto(db, ponto);
  }
  if (distanciaKm(origem, ponto) < DISTANCIA_MINIMA_KM) throw new ErroHttp(400, 'O pacote já sairia de onde você está. Escolha outra origem.');

  const postadoEm = new Date();
  const pernas = await porRuas(calcularRota(origem, ponto, modalidade), buscarEstrada);
  const simulacao = simular(origem, ponto, cidade, pernas, { modalidade, postadoEm });
  const [passagens, ...perto] = await Promise.all([
    listarPassagens(db, simulacao.trechos),
    ...[origem, ponto].map((p) => maioresPerto(db, p.lat, p.lon, CIDADES_EM_VOLTA)),
  ]);
  const arredores = [...new Map(perto.flat().map((c) => [`${c.lat} ${c.lon}`, c])).values()];
  return {
    codigo, modalidade, postadoEm: postadoEm.toISOString(), origem, destino: { ...ponto, cidade }, arredores,
    ...simulacao, trechos: simulacao.trechos.map((t, i) => ({ ...t, passagens: passagens[i]! })),
  };
}
