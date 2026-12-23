import { gzipSync } from 'node:zlib';
import request from 'supertest';
import { criarApp } from '../src/app.js';
import { importarLugares } from '../src/modules/lugares/importar.js';
import { criarBanco, type Banco } from '../src/shared/banco.js';
import type { Mensagem } from '../src/shared/correio.js';
import { migrar } from '../src/shared/migrar.js';

const URL_TESTE = process.env.TEST_DATABASE_URL ?? 'postgres://rastreio:rastreio@localhost:5432/rastreio_teste';

export type App = ReturnType<typeof criarApp>;
export const ana = { nome: 'Ana', email: 'ana@exemplo.com', senha: 'girafa azul no telhado' };

/** E-mails "enviados" nos testes, do mais antigo para o mais novo. */
export const caixa: Mensagem[] = [];
export const ultimoToken = () => /#(?:cadastro|senha)=([\w-]+)/.exec(caixa.at(-1)?.texto ?? '')?.[1] ?? '';

export async function prepararBanco(): Promise<Banco> {
  // Os testes apagam tudo: nunca podem apontar para outro banco.
  if (!new URL(URL_TESTE).pathname.endsWith('_teste')) throw new Error('O banco de testes precisa terminar em "_teste".');
  // Um schema por processo de teste: os arquivos rodam em paralelo sem se misturar.
  const schema = `teste_${Number(process.env.VITEST_POOL_ID ?? 0)}`;
  const criador = criarBanco(URL_TESTE, 1);
  await criador.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  await criador.end();
  const banco = criarBanco(`${URL_TESTE}?options=${encodeURIComponent(`-c search_path=${schema}`)}`);
  await migrar(banco);
  return banco;
}

export async function limpar(banco: Banco) {
  caixa.length = 0;
  await banco.query('TRUNCATE usuarios, tentativas_login, tokens_email, cotas CASCADE');
}

type Opcoes = NonNullable<Parameters<typeof criarApp>[1]>;

/** Limites altos e nenhuma saída para a internet, a não ser que o teste peça. */
export const appDeTeste = (banco: Banco, { limites, ...opcoes }: Opcoes = {}, ctx: Partial<Parameters<typeof criarApp>[0]> = {}) =>
  criarApp(
    {
      banco,
      correio: async (mensagem) => void caixa.push(mensagem),
      senhaVazada: async () => false,
      chaveSegredos: Buffer.alloc(32, 7),
      urlDoSite: 'https://site.exemplo',
      emailsPorDia: 1000,
      buscarEstrada: async () => null,
      buscarQuadro: async () => null,
      ...ctx,
    },
    { ...opcoes, limites: { geral: 10_000, loginFalho: 1000, emails: 1000, contasNovas: 1000, codigos: 1000, viagens: 1000, quadros: 1000, ...limites } },
  );

/** Um navegador no próprio site: guarda cookies e manda Sec-Fetch-Site. */
export const navegador = (app: App) => request.agent(app).set('Sec-Fetch-Site', 'same-origin');

export async function novoVisitante(app: App) {
  const agente = navegador(app);
  const { body } = await agente.post('/api/auth/visitante').expect(201);
  return { agente, id: body.usuario.id as string };
}

export async function novaConta(app: App, dados = ana) {
  const agente = navegador(app);
  await agente.post('/api/auth/cadastro').send({ email: dados.email }).expect(202);
  const { body } = await agente.post('/api/auth/cadastro/concluir').send({ ...dados, token: ultimoToken() }).expect(201);
  return { agente, id: body.usuario.id as string };
}

/** Um mundo pequeno, no mesmo formato de dados/lugares.tsv.gz. */
export const LUGARES = [
  'E\tBR\t27\tSão Paulo',
  'E\tFR\t11\tÎle-de-France',
  'E\tGB\tENG\tInglaterra',
  'C\t1\tBR\t27\tBauru\t-22.3147\t-49.0606\t379297\tbauru\tAmerica/Sao_Paulo',
  'C\t2\tBR\t27\tJaú\t-22.2964\t-48.5578\t150252\tjahu|jau\tAmerica/Sao_Paulo',
  'C\t8\tBR\t27\tSão Paulo\t-23.5329\t-46.6395\t11904961\tsao paulo\tAmerica/Sao_Paulo',
  'C\t9\tBR\t27\tTaboão da Serra\t-23.6019\t-46.7526\t285570\ttaboao da serra\tAmerica/Sao_Paulo',
  'C\t3\tFR\t11\tParis\t48.8534\t2.3488\t2138551\tparis|parigi\tEurope/Paris',
  'C\t4\tFR\t\tParigné\t48.4278\t-1.1903\t1400\tparigne\tEurope/Paris',
  'C\t5\tGB\tENG\tLondres\t51.5085\t-0.1257\t8961989\tlondon|londres\tEurope/London',
  'C\t6\tFJ\t\tLambasa\t-16.4332\t179.3645\t24187\tlambasa\tPacific/Fiji',
  'C\t7\tWS\t\tApia\t-13.8333\t-171.7667\t40407\tapia\tPacific/Apia',
];
export const carregarLugares = (banco: Banco, linhas = LUGARES) => importarLugares(banco, gzipSync(linhas.join('\n')));
