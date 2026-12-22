import request from 'supertest';
import { criarApp } from '../src/app.js';
import { criarBanco, type Banco } from '../src/shared/banco.js';
import { migrar } from '../src/shared/migrar.js';

const URL_TESTE = process.env.TEST_DATABASE_URL ?? 'postgres://rastreio:rastreio@localhost:5432/rastreio_teste';

export type App = ReturnType<typeof criarApp>;
export const ana = { nome: 'Ana', email: 'ana@exemplo.com', senha: 'girafa azul no telhado' };

export async function prepararBanco(): Promise<Banco> {
  // Os testes apagam tudo: nunca podem apontar para outro banco.
  if (!new URL(URL_TESTE).pathname.endsWith('_teste')) throw new Error('O banco de testes precisa terminar em "_teste".');
  const banco = criarBanco(URL_TESTE);
  await migrar(banco);
  return banco;
}

export const limpar = (banco: Banco) => banco.query('TRUNCATE usuarios, tentativas_login CASCADE');

/** Limites altos e nenhuma consulta à internet, a não ser que o teste peça. */
export const appDeTeste = (banco: Banco, { limites = {}, ...opcoes }: Parameters<typeof criarApp>[1] = {}) =>
  criarApp(banco, {
    senhaVazada: async () => false,
    ...opcoes,
    limites: { geral: 10_000, loginFalho: 1000, contasNovas: 1000, codigos: 1000, ...limites },
  });

/** Um navegador no próprio site: guarda cookies e manda Sec-Fetch-Site. */
export const navegador = (app: App) => request.agent(app).set('Sec-Fetch-Site', 'same-origin');

export async function novoVisitante(app: App) {
  const agente = navegador(app);
  const { body } = await agente.post('/api/auth/visitante').expect(201);
  return { agente, id: body.usuario.id as string };
}
