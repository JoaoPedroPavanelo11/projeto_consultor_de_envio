import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { z } from 'zod';
import { registrar } from '../../shared/registro.js';

export type Endereco = { z: number; x: number; y: number };
/** Um quadro do mapa de ruas (vector tile), já compactado. Devolve null quando o serviço não respondeu. */
export type BuscarQuadro = (endereco: Endereco) => Promise<Buffer | null>;

/** O que o site desenha. O quadro original traz também lojas, números de casas e nomes em 70 idiomas. */
const CAMADAS = new Set(['water', 'waterway', 'park', 'aeroway', 'building', 'transportation', 'transportation_name']);

function lerNumero(dados: Buffer, inicio: number): [valor: number, fim: number] {
  let valor = 0, peso = 1, i = inicio;
  for (; dados[i]! >= 128; i++, peso *= 128) valor += (dados[i]! & 127) * peso;
  return [valor + dados[i]! * peso, i + 1];
}

/**
 * Tira do quadro as camadas que não usamos. No formato (protobuf), cada camada é um
 * bloco com o tamanho na frente e o nome logo no começo: dá para pular as outras
 * sem decodificar nada.
 */
export function filtrarCamadas(quadro: Buffer): Buffer {
  const ficam: Buffer[] = [];
  for (let i = 0; i < quadro.length; ) {
    const [, depoisDaMarca] = lerNumero(quadro, i);
    const [tamanho, inicio] = lerNumero(quadro, depoisDaMarca);
    const fim = inicio + tamanho;
    if (!(fim <= quadro.length)) throw new Error('quadro cortado');
    for (let j = inicio; j < fim; ) {
      const [marca, k] = lerNumero(quadro, j);
      const [valor, depois] = lerNumero(quadro, k);
      if (marca === 0x0a) {
        if (CAMADAS.has(quadro.toString('utf8', depois, depois + valor))) ficam.push(quadro.subarray(i, fim));
        break;
      }
      // Campos numéricos terminam em "depois"; os de texto e listas trazem o tamanho.
      j = (marca & 7) === 2 ? depois + valor : depois;
    }
    i = fim;
  }
  return Buffer.concat(ficam);
}

const indice = z.object({ tiles: z.array(z.string()).min(1) });
const MEMORIA_MAXIMA = 48 * 1024 * 1024;
const TAMANHO_MAXIMO = 8 * 1024 * 1024;
const UM_DIA = 24 * 60 * 60 * 1000;

type Opcoes = { prazoMs?: number; buscar?: typeof fetch; memoria?: number };

/**
 * Os quadros vêm de um serviço de mapas com dados do OpenStreetMap, sempre pelo nosso
 * servidor: o navegador não fala com terceiros, e eles não veem quem está olhando.
 */
export function consultarQuadros(urlDoIndice: string, { prazoMs = 6000, buscar = fetch, memoria = MEMORIA_MAXIMA }: Opcoes = {}): BuscarQuadro {
  const guardados = new Map<string, Buffer>();
  const aCaminho = new Map<string, Promise<Buffer>>();
  let ocupado = 0;
  let modelo: { url: Promise<string>; ate: number } | undefined;

  async function baixar(url: string) {
    const res = await buscar(url, { headers: { 'User-Agent': 'simulador-de-entregas/1.0' }, redirect: 'error', signal: AbortSignal.timeout(prazoMs) });
    // Quadro sem nada, no meio do mar.
    if (res.status === 204 || res.status === 404) return Buffer.alloc(0);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const dados = Buffer.from(await res.arrayBuffer());
    if (dados.length > TAMANHO_MAXIMO) throw new Error('quadro grande demais');
    return dados;
  }

  // O endereço dos quadros muda a cada atualização do mapa: o serviço diz qual é o atual.
  function enderecoAtual(): Promise<string> {
    if (!modelo || modelo.ate < Date.now()) {
      const url = baixar(urlDoIndice).then((dados) => {
        const [molde] = indice.parse(JSON.parse(dados.toString())).tiles;
        if (new URL(molde!).origin !== new URL(urlDoIndice).origin) throw new Error('quadros em outro servidor');
        return molde!;
      });
      const novo = (modelo = { url, ate: Date.now() + UM_DIA });
      url.catch(() => modelo === novo && (modelo = undefined));
    }
    return modelo.url;
  }

  async function preparar({ z, x, y }: Endereco): Promise<Buffer> {
    const molde = await enderecoAtual();
    const bruto = await baixar(molde.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
    const aberto = bruto[0] === 0x1f && bruto[1] === 0x8b ? await promisify(gunzip)(bruto, { maxOutputLength: 4 * TAMANHO_MAXIMO }) : bruto;
    return promisify(gzip)(filtrarCamadas(aberto));
  }

  return async (endereco) => {
    const chave = `${endereco.z}/${endereco.x}/${endereco.y}`;
    const pronto = guardados.get(chave);
    if (pronto) {
      // Volta para o fim da fila: sai primeiro o que faz mais tempo que ninguém pede.
      guardados.delete(chave);
      guardados.set(chave, pronto);
      return pronto;
    }
    let busca = aCaminho.get(chave);
    if (!busca) {
      busca = preparar(endereco).finally(() => aCaminho.delete(chave));
      aCaminho.set(chave, busca);
      busca.then((dados) => {
        guardados.set(chave, dados);
        ocupado += dados.length;
        for (const [antiga, valor] of guardados) {
          if (ocupado <= memoria) break;
          guardados.delete(antiga);
          ocupado -= valor.length;
        }
      }, () => {});
    }
    try {
      return await busca;
    } catch (erro) {
      // Sem a mensagem, que poderia trazer o endereço do quadro.
      registrar('WARNING', 'consulta_do_mapa_falhou', { motivo: (erro as Error).name });
      return null;
    }
  };
}
