import request from 'supertest';
import { criarApp } from '../src/app.js';
import type { Contexto } from '../src/modules/auth/contexto.js';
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
export const appDeTeste = (banco: Banco, { limites, ...opcoes }: Opcoes = {}, ctx: Partial<Contexto> = {}) =>
  criarApp(
    {
      banco,
      correio: async (mensagem) => void caixa.push(mensagem),
      senhaVazada: async () => false,
      chaveSegredos: Buffer.alloc(32, 7),
      urlDoSite: 'https://site.exemplo',
      emailsPorDia: 1000,
      ...ctx,
    },
    { ...opcoes, limites: { geral: 10_000, loginFalho: 1000, emails: 1000, contasNovas: 1000, codigos: 1000, ...limites } },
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
