import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { limparExpirados } from '../src/modules/auth/repositorio.js';
import type { Banco } from '../src/shared/banco.js';
import { ana, appDeTeste, limpar, navegador, novoVisitante, prepararBanco, type App } from './apoio.js';

let banco: Banco;
let app: App;

beforeAll(async () => {
  banco = await prepararBanco();
  app = appDeTeste(banco);
});
beforeEach(() => limpar(banco));
afterAll(() => banco.end());

describe('cadastro', () => {
  it('cria a conta, já entra e nunca devolve a senha', async () => {
    const agente = navegador(app);
    const { body } = await agente.post('/api/auth/cadastro').send(ana).expect(201);
    expect(body.usuario).toEqual({ id: expect.any(String), nome: 'Ana', email: ana.email, visitante: false });
    await agente.get('/api/auth/eu').expect(200, body);
  });

  it('guarda a senha e o token só como hash', async () => {
    const res = await navegador(app).post('/api/auth/cadastro').send(ana);
    const token = /sessao=([^;]+)/.exec(res.headers['set-cookie']![0]!)![1]!;
    const { rows } = await banco.query('SELECT senha_hash, token_hash FROM usuarios u JOIN sessoes s ON s.usuario_id = u.id');
    expect(rows[0].senha_hash).not.toContain(ana.senha);
    expect(rows[0].token_hash.toString()).not.toContain(token);
  });

  it('recusa e-mail repetido, mesmo com maiúsculas ou em pedidos simultâneos', async () => {
    const respostas = await Promise.all(
      [ana.email, 'ANA@exemplo.com', ' Ana@Exemplo.com '].map((email) => navegador(app).post('/api/auth/cadastro').send({ ...ana, email })),
    );
    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it.each([
    ['e-mail inválido', { ...ana, email: 'ana' }],
    ['senha curta', { ...ana, senha: '14-caracteres!' }],
    ['nome com caractere nulo', { ...ana, nome: 'A\u0000na' }],
    ['nome vazio', { ...ana, nome: '  ' }],
    ['corpo vazio', undefined],
  ])('recusa %s', async (_caso, corpo) => {
    const { body } = await navegador(app).post('/api/auth/cadastro').send(corpo).expect(400);
    expect(body.erro).toEqual(expect.any(String));
  });

  it('responde 400 a JSON malformado', async () => {
    await navegador(app).post('/api/auth/cadastro').type('json').send('{oi').expect(400);
  });
});

describe('login e sessão', () => {
  it('entra com a senha certa', async () => {
    await navegador(app).post('/api/auth/cadastro').send(ana);
    const { body } = await navegador(app).post('/api/auth/login').send(ana).expect(200);
    expect(body.usuario.nome).toBe('Ana');
    expect(body.usuario).not.toHaveProperty('senha_hash');
  });

  it('dá a mesma resposta para senha errada e e-mail inexistente', async () => {
    await navegador(app).post('/api/auth/cadastro').send(ana);
    const errada = await navegador(app).post('/api/auth/login').send({ ...ana, senha: 'outra-senha' }).expect(401);
    const inexistente = await navegador(app).post('/api/auth/login').send({ ...ana, email: 'x@exemplo.com' }).expect(401);
    expect(errada.body).toEqual(inexistente.body);
  });

  it('bloqueia o IP depois de muitas falhas', async () => {
    const restrito = appDeTeste(banco, { limites: { loginFalho: 2 } });
    const tentar = () => navegador(restrito).post('/api/auth/login').send(ana);
    await tentar().expect(401);
    await tentar().expect(401);
    await tentar().expect(429);
  });

  it('sair invalida a sessão no servidor, não só no navegador', async () => {
    const res = await navegador(app).post('/api/auth/visitante');
    const cookie = res.headers['set-cookie']![0]!.split(';')[0]!;
    await navegador(app).get('/api/auth/eu').set('Cookie', cookie).expect(200);
    await navegador(app).post('/api/auth/sair').set('Cookie', cookie).expect(204);
    await navegador(app).get('/api/auth/eu').set('Cookie', cookie).expect(401);
  });

  it('protege o cookie, com __Host- e Secure em produção', async () => {
    const res = await navegador(appDeTeste(banco, { producao: true })).post('/api/auth/visitante');
    expect(res.headers['set-cookie']![0]).toMatch(/^__Host-sessao=.*Path=\/.*HttpOnly; Secure; SameSite=Strict/);
  });

  it('recusa sessão vencida, e a limpeza apaga só visitantes sem sessão', async () => {
    const vencido = await novoVisitante(app);
    const ativo = await novoVisitante(app);
    await navegador(app).post('/api/auth/cadastro').send(ana);
    await banco.query("UPDATE sessoes SET expira_em = now() - interval '1 second' WHERE usuario_id <> $1", [ativo.id]);
    await vencido.agente.get('/api/auth/eu').expect(401);

    await limparExpirados(banco);
    const { rows } = await banco.query('SELECT nome FROM usuarios ORDER BY nome');
    expect(rows.map((r) => r.nome)).toEqual(['Ana', 'Visitante']);
    await ativo.agente.get('/api/auth/eu').expect(200);
  });
});
