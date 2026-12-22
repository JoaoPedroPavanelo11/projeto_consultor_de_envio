import type { Executor } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import { pertenceAoUsuario } from '../codigos/repositorio.js';
import { cidadePorId, maioresPerto, type Cidade } from '../lugares/repositorio.js';
import { cidadeDoPonto } from '../lugares/servico.js';
import { distanciaKm, type Ponto } from './geografia.js';
import { simular, type Simulacao } from './simulacao.js';

const DISTANCIA_MINIMA_KM = 2;
const CIDADES_EM_VOLTA = 12;

export type Pedido = { codigo: string; origem: number; destino: { cidade: number } | Ponto };
export type Viagem = Simulacao & {
  codigo: string;
  origem: Cidade;
  destino: Ponto & { cidade: Cidade };
  /** Cidades conhecidas em volta das duas pontas, para o mapa. */
  arredores: (Ponto & { nome: string })[];
};

/** 2 casas decimais são cerca de 1 km: dá para desenhar o mapa, não para achar a casa. */
const arredondar = ({ lat, lon }: Ponto): Ponto => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });

/** Calcula e devolve. Nada daqui é gravado: a localização só existe durante o pedido. */
export async function localizar(db: Executor, usuarioId: string, { codigo, origem: origemId, destino }: Pedido): Promise<Viagem> {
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

  const perto = await Promise.all([origem, ponto].map((p) => maioresPerto(db, p.lat, p.lon, CIDADES_EM_VOLTA)));
  const arredores = [...new Map(perto.flat().map((c) => [`${c.lat} ${c.lon}`, c])).values()];
  return { codigo, origem, destino: { ...ponto, cidade }, arredores, ...simular(origem, ponto, cidade) };
}
