import request from 'supertest';
import { criarApp } from '../src/app.js';
import { criarBanco, type Banco } from '../src/shared/banco.js';
import { migrar } from '../src/shared/migrar.js';

const URL_TESTE = process.env.TEST_DATABASE_URL ?? 'postgres://rastreio:rastreio@localhost:5432/rastreio_teste';

export async function prepararBanco(): Promise<Banco> {
  // Os testes apagam tudo: nunca podem apontar para outro banco.
  if (!new URL(URL_TESTE).pathname.endsWith('_teste')) throw new Error('O banco de testes precisa terminar em "_teste".');
  const banco = criarBanco(URL_TESTE);
  await migrar(banco);
  return banco;
}

export const limpar = (banco: Banco) => banco.query('TRUNCATE usuarios CASCADE');

export const appDeTeste = (banco: Banco, limites = {}) =>
  criarApp(banco, { limites: { loginFalho: 1000, contasNovas: 1000, codigos: 1000, ...limites } });

export async function novoVisitante(app: ReturnType<typeof criarApp>) {
  const agente = request.agent(app);
  const { body } = await agente.post('/api/auth/visitante').expect(201);
  return { agente, id: body.usuario.id as string };
}
