import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { limparExpirados } from '../src/modules/auth/repositorio.js';
import type { Banco } from '../src/shared/banco.js';
import { ana, appDeTeste, caixa, limpar, navegador, novaConta, novoVisitante, prepararBanco, ultimoToken, type App } from './apoio.js';

let banco: Banco;
let app: App;

beforeAll(async () => {
  banco = await prepararBanco();
  app = appDeTeste(banco);
});
beforeEach(() => limpar(banco));
afterAll(() => banco.end());

const pedir = (caminho: string, email = ana.email) => navegador(app).post(`/api/auth/${caminho}`).send({ email });
const concluir = (dados: object) => navegador(app).post('/api/auth/cadastro/concluir').send({ ...ana, ...dados });
const redefinir = (token: string, senha = 'capivara de bicicleta') => navegador(app).post('/api/auth/senha/redefinir').send({ token, senha });
const entrar = (senha = ana.senha) => navegador(app).post('/api/auth/login').send({ email: ana.email, senha });

describe('cadastro com confirmação de e-mail', () => {
  it('só cria a conta depois do link, e já entra', async () => {
    await pedir('cadastro', ' ANA@Exemplo.com ').expect(202);
    expect((await banco.query('SELECT 1 FROM usuarios')).rowCount).toBe(0);
    expect(caixa).toMatchObject([{ para: ana.email }]);
    expect(caixa[0]!.texto).toContain('https://site.exemplo/#cadastro=');

    const agente = navegador(app);
    const { body } = await agente.post('/api/auth/cadastro/concluir').send({ ...ana, token: ultimoToken() }).expect(201);
    expect(body.usuario).toEqual({ id: expect.any(String), nome: 'Ana', email: ana.email, visitante: false, segundoFator: false });
    await agente.get('/api/auth/eu').expect(200, body);
  });

  it('responde igual para e-mail novo e já cadastrado; só o dono descobre', async () => {
    const novo = await pedir('cadastro').expect(202);
    await concluir({ token: ultimoToken() }).expect(201);
    const repetido = await pedir('cadastro').expect(202);
    expect(repetido.body).toEqual(novo.body);
    expect(caixa.map((m) => m.assunto)).toEqual(['Confirme seu e-mail', 'Você já tem uma conta']);
    expect(ultimoToken()).toBe('');
  });

  it('o link funciona uma vez, mesmo com pedidos simultâneos', async () => {
    await pedir('cadastro');
    const token = ultimoToken();
    const status = (await Promise.all([1, 2, 3].map(() => concluir({ token })))).map((r) => r.status);
    expect(status.sort()).toEqual([201, 410, 410]);
  });

  it('recusa link vencido, inventado ou de outro tipo', async () => {
    await pedir('cadastro');
    const token = ultimoToken();
    await redefinir(token).expect(410);
    await concluir({ token: 'inventado' }).expect(410);
    await banco.query("UPDATE tokens_email SET expira_em = now() - interval '1 second'");
    await concluir({ token }).expect(410);
  });

  it('senha recusada não gasta o link', async () => {
    await pedir('cadastro');
    const token = ultimoToken();
    await concluir({ token, senha: 'aaaaaaaaaaaaaaaaaa' }).expect(400);
    await concluir({ token }).expect(201);
  });

  it('guarda senha, sessão e link só como hash', async () => {
    await pedir('cadastro');
    const link = ultimoToken();
    const { rows: [t] } = await banco.query('SELECT token_hash FROM tokens_email');
    expect(t.token_hash.toString('base64url')).not.toBe(link);
    const res = await concluir({ token: link });
    const sessao = /sessao=([^;]+)/.exec(res.headers['set-cookie']![0]!)![1]!;
    const { rows: [u] } = await banco.query('SELECT senha_hash, token_hash FROM usuarios u JOIN sessoes s ON s.usuario_id = u.id');
    expect(u.senha_hash).not.toContain(ana.senha);
    expect(u.token_hash.toString('base64url')).not.toBe(sessao);
  });

  it.each([
    ['senha curta', { senha: '14-caracteres!' }],
    ['nome vazio', { nome: '  ' }],
    ['nome com caractere nulo', { nome: 'A\u0000na' }],
  ])('recusa %s', async (_caso, dados) => {
    await concluir({ token: 'x', ...dados }).expect(400);
  });

  it('recusa e-mail inválido, corpo vazio e JSON malformado', async () => {
    await pedir('cadastro', 'ana').expect(400);
    await navegador(app).post('/api/auth/cadastro').expect(400);
    await navegador(app).post('/api/auth/cadastro').type('json').send('{oi').expect(400);
  });
});

describe('recuperação de senha', () => {
  it('troca a senha, encerra as sessões, avisa e não entra direto', async () => {
    const { agente } = await novaConta(app);
    await pedir('senha/esqueci').expect(202);
    const res = await redefinir(ultimoToken()).expect(204);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(caixa.at(-1)).toMatchObject({ para: ana.email, assunto: 'Sua senha foi alterada' });
    await agente.get('/api/auth/eu').expect(401);
    await entrar().expect(401);
    await entrar('capivara de bicicleta').expect(200);
  });

  it('responde igual quando a conta não existe', async () => {
    const semConta = await pedir('senha/esqueci').expect(202);
    expect(caixa.at(-1)!.assunto).toBe('Não encontramos sua conta');
    await novaConta(app);
    const comConta = await pedir('senha/esqueci').expect(202);
    expect(comConta.body).toEqual(semConta.body);
  });

  it('usar um link invalida os outros', async () => {
    await novaConta(app);
    await pedir('senha/esqueci');
    const primeiro = ultimoToken();
    await pedir('senha/esqueci');
    await redefinir(ultimoToken()).expect(204);
    await redefinir(primeiro).expect(410);
  });

  it('libera a conta bloqueada por tentativas de outra pessoa', async () => {
    await novaConta(app);
    for (let i = 0; i < 5; i++) await entrar('errada');
    await entrar().expect(429);
    await pedir('senha/esqueci');
    await redefinir(ultimoToken()).expect(204);
    await entrar('capivara de bicicleta').expect(200);
  });
});

describe('troca de senha', () => {
  it('exige a atual, encerra as outras sessões e mantém a de quem trocou', async () => {
    const { agente } = await novaConta(app);
    const outro = navegador(app);
    await outro.post('/api/auth/login').send(ana).expect(200);
    const trocar = (senhaAtual: string, senha = 'capivara de bicicleta') => agente.post('/api/auth/senha/trocar').send({ senhaAtual, senha });
    await trocar('errada').expect(403);
    await trocar(ana.senha, 'curta').expect(400);
    await trocar(ana.senha).expect(204);
    await agente.get('/api/auth/eu').expect(200);
    await outro.get('/api/auth/eu').expect(401);
    expect(caixa.at(-1)!.assunto).toBe('Sua senha foi alterada');
    await entrar('capivara de bicicleta').expect(200);
  });

  it('não existe para visitante', async () => {
    const { agente } = await novoVisitante(app);
    await agente.post('/api/auth/senha/trocar').send({ senhaAtual: 'x', senha: ana.senha }).expect(403);
  });
});

describe('login e sessão', () => {
  it('entra com a senha certa, sem devolver o hash', async () => {
    await novaConta(app);
    const { body } = await entrar().expect(200);
    expect(body.usuario.nome).toBe('Ana');
    expect(body.usuario).not.toHaveProperty('senha_hash');
  });

  it('dá a mesma resposta para senha errada e e-mail inexistente', async () => {
    await novaConta(app);
    const errada = await entrar('outra-senha').expect(401);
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
    await novaConta(app);
    await banco.query("UPDATE sessoes SET expira_em = now() - interval '1 second' WHERE usuario_id <> $1", [ativo.id]);
    await vencido.agente.get('/api/auth/eu').expect(401);

    await limparExpirados(banco);
    const { rows } = await banco.query('SELECT nome FROM usuarios ORDER BY nome');
    expect(rows.map((r) => r.nome)).toEqual(['Ana', 'Visitante']);
    await ativo.agente.get('/api/auth/eu').expect(200);
  });
});
