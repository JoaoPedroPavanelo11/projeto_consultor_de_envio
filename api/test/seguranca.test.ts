import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { comVaga } from '../src/modules/auth/fila.js';
import { consultarVazamentos } from '../src/modules/auth/politica-de-senha.js';
import { limparExpirados } from '../src/modules/auth/repositorio.js';
import type { Banco } from '../src/shared/banco.js';
import { lerConfig } from '../src/shared/config.js';
import { registrar } from '../src/shared/registro.js';
import { prepararUsuarioDoApp } from '../src/shared/usuario-do-app.js';
import { ana, appDeTeste, caixa, limpar, navegador, novaConta, novoVisitante, prepararBanco, ultimoToken, type App } from './apoio.js';

let banco: Banco;
let app: App;
let registros: string[];

beforeAll(async () => {
  banco = await prepararBanco();
  app = appDeTeste(banco);
});
beforeEach(async () => {
  await limpar(banco);
  registros = [];
  registrar.emTeste = (linha) => registros.push(linha);
});
afterEach(() => {
  registrar.emTeste = undefined;
  vi.unstubAllGlobals();
});
afterAll(() => banco.end());

const eventos = () => registros.map((r) => JSON.parse(r).evento);
const cadastrar = async () => (await novaConta(app)).agente;
const pedirCadastro = (alvo: App, email = ana.email) => navegador(alvo).post('/api/auth/cadastro').send({ email });
const concluir = (alvo: App, dados = {}) => navegador(alvo).post('/api/auth/cadastro/concluir').send({ ...ana, token: ultimoToken(), ...dados });
const tentar = (senha = 'senha errada mesmo') => navegador(app).post('/api/auth/login').send({ email: ana.email, senha });

describe('A01 controle de acesso', () => {
  it('nega por padrão: até rota inexistente pede login', async () => {
    await navegador(app).get('/api/qualquer-coisa').expect(401);
    const { agente } = await novoVisitante(app);
    await agente.get('/api/qualquer-coisa').expect(404);
  });

  it.each([
    ['outro site', { 'Sec-Fetch-Site': 'cross-site' }],
    ['subdomínio vizinho', { 'Sec-Fetch-Site': 'same-site' }],
    ['Origin de outro site', { Origin: 'https://mau.exemplo' }],
    ['Origin null', { Origin: 'null' }],
    ['nenhum cabeçalho de origem', {}],
  ])('barra pedido que altera dados vindo de %s', async (_caso, cabecalhos) => {
    await request(app).post('/api/auth/visitante').set(cabecalhos).expect(403);
    expect(eventos()).toEqual(['origem_recusada']);
  });

  it('aceita navegador antigo quando o Origin é o próprio site', async () => {
    await request(app).post('/api/auth/visitante').set({ Host: 'app.exemplo', Origin: 'https://app.exemplo' }).expect(201);
  });

  it('limita o total de pedidos por IP', async () => {
    const restrito = appDeTeste(banco, { limites: { geral: 1 } });
    await navegador(restrito).get('/api/saude').expect(200);
    await navegador(restrito).get('/api/saude').expect(429);
    expect(eventos()).toEqual(['limite_excedido']);
  });
});

describe('A02 configuração', () => {
  it('manda os cabeçalhos de segurança e não anuncia o Express', async () => {
    const { headers } = await request(app).get('/api/saude').expect(200);
    expect(headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
    expect(headers['strict-transport-security']).toMatch(/max-age=31536000/);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['cache-control']).toBe('no-store');
    expect(headers).not.toHaveProperty('x-powered-by');
  });

  it('não sobe em produção com configuração insegura, e o erro não mostra segredos', () => {
    const seguro = {
      NODE_ENV: 'production', TRUST_PROXY: '1', APP_URL: 'https://site.exemplo', EMAIL_REMETENTE: 'a@b.c',
      DATABASE_URL: 'postgres://u:segredo@db.exemplo/x?sslmode=verify-full', SMTP_URL: 'smtps://u:segredo@smtp.exemplo',
      CHAVE_SEGREDOS: Buffer.alloc(32).toString('base64'),
    };
    expect(lerConfig(seguro)).toMatchObject({ producao: true, trustProxy: 1, urlDoSite: 'https://site.exemplo' });
    for (const nome of ['TRUST_PROXY', 'APP_URL', 'SMTP_URL', 'EMAIL_REMETENTE', 'CHAVE_SEGREDOS'])
      expect(() => lerConfig({ ...seguro, [nome]: undefined })).toThrow(nome);
    // Sem e-mail, só com a escolha explícita de não ter contas: esquecer a variável não pode desligar o cadastro.
    const semEmail = { ...seguro, SMTP_URL: undefined, EMAIL_REMETENTE: undefined };
    expect(lerConfig({ ...semEmail, CONTAS: 'nao' })).toMatchObject({ producao: true, contas: false });
    expect(() => lerConfig({ ...semEmail, CONTAS: 'não' })).toThrow('CONTAS');
    for (const [nome, valor] of [
      ['DATABASE_URL', 'postgres://u:segredo@db.exemplo/x'], ['DATABASE_URL', 'postgres://u:segredo@ep-x-pooler.db.exemplo/x?sslmode=verify-full'], ['SMTP_URL', 'smtp://u:segredo@smtp.exemplo'],
      ['APP_URL', 'http://segredo.exemplo'], ['CHAVE_SEGREDOS', 'segredo'],
    ] as const) {
      const ler = () => lerConfig({ ...seguro, [nome]: valor });
      expect(ler).toThrow(nome);
      expect(ler).not.toThrow(/segredo/);
    }
  });

  it('sem contas, as rotas de conta não existem e o visitante usa o resto', async () => {
    const semContas = appDeTeste(banco, { contas: false });
    await request(app).get('/api/auth/opcoes').expect(200, { contas: true });
    await request(semContas).get('/api/auth/opcoes').expect(200, { contas: false });
    const { agente } = await novoVisitante(semContas);
    for (const rota of ['login', 'cadastro', 'cadastro/concluir', 'senha/esqueci', 'senha/redefinir', 'senha/trocar', '2fa/iniciar', '2fa/ativar', '2fa/desativar'])
      await agente.post(`/api/auth/${rota}`).send({ email: ana.email, senha: ana.senha }).expect(404);
    expect(caixa).toHaveLength(0);
    await agente.post('/api/codigos').expect(201);
    await agente.post('/api/auth/excluir-conta').expect(204);
  });

  it('o usuário restrito do banco não pode ser a conta dona nem ficar sem senha', async () => {
    const dona = (await banco.query<{ u: string }>('SELECT current_user AS u')).rows[0]!.u;
    for (const credencial of [`${dona}:senha`, 'outro', '']) await expect(prepararUsuarioDoApp(banco, `postgres://${credencial}@db.exemplo/x`)).rejects.toThrow(/usuário próprio/);
  });

  it('o site só carrega os próprios arquivos, e a API continua fechada', async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'site-'));
    await writeFile(join(pasta, 'index.html'), '<h1>oi</h1>');
    const comSite = appDeTeste(banco, { pastaDoSite: pasta });
    const { headers } = await request(comSite).get('/').expect(200, '<h1>oi</h1>');
    expect(headers['content-security-policy']).toMatch(/^default-src 'none';script-src 'self';/);
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['cache-control']).toBe('no-cache');
    await request(comSite).get('/api/qualquer-coisa').expect(401);
    await request(comSite).get('/..%2f..%2fetc%2fpasswd').expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    await rm(pasta, { recursive: true });
  });
});

describe('A05 injeção', () => {
  it('trata SQL como texto comum', async () => {
    const nome = "'); DROP TABLE usuarios; --";
    await pedirCadastro(app);
    const { body } = await concluir(app, { nome }).expect(201);
    expect(body.usuario.nome).toBe(nome);
  });

  it('recusa objeto no lugar de texto', async () => {
    await navegador(app).post('/api/auth/login').send({ email: { $ne: '' }, senha: { $ne: '' } }).expect(400);
  });
});

describe('A07 autenticação', () => {
  it('bloqueia a conta após 5 falhas, mesmo com a senha certa e de outro IP', async () => {
    await cadastrar();
    for (let i = 0; i < 5; i++) await tentar().expect(401);
    const res = await tentar(ana.senha).expect(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(25);

    await banco.query('UPDATE tentativas_login SET liberado_em = now()');
    await tentar().expect(401);
    // Continuou errando: a espera dobra.
    expect(Number((await tentar().expect(429)).headers['retry-after'])).toBeGreaterThan(55);

    await banco.query('UPDATE tentativas_login SET liberado_em = now()');
    await tentar(ana.senha).expect(200);
    expect((await banco.query('SELECT 1 FROM tentativas_login')).rowCount).toBe(0);
  });

  it('tentativas simultâneas não furam o bloqueio', async () => {
    await cadastrar();
    const status = (await Promise.all(Array.from({ length: 15 }, () => tentar()))).map((r) => r.status);
    expect(status.filter((s) => s === 401)).toHaveLength(5);
    expect(status.filter((s) => s === 429)).toHaveLength(10);
  });

  it('conta inexistente bloqueia igual, sem revelar que não existe', async () => {
    for (let i = 0; i < 5; i++) await tentar().expect(401);
    await tentar().expect(429);
  });

  it('esquece falhas depois de uma hora, e a limpeza as apaga', async () => {
    for (let i = 0; i < 4; i++) await tentar().expect(401);
    await banco.query("UPDATE tentativas_login SET ultima_em = now() - interval '61 minutes'");
    await tentar().expect(401);
    await tentar().expect(401);
    await banco.query("UPDATE tentativas_login SET ultima_em = now() - interval '61 minutes'");
    await limparExpirados(banco);
    expect((await banco.query('SELECT 1 FROM tentativas_login')).rowCount).toBe(0);
  });

  it.each([
    ['repetitiva', 'aaaaaaaaaaaaaaaaaaaa'],
    ['igual ao e-mail', 'ANA@exemplo.com'],
  ])('recusa senha %s', async (_caso, senha) => {
    await pedirCadastro(app);
    await concluir(app, { senha }).expect(400);
  });

  it('recusa senha vazada', async () => {
    const alvo = appDeTeste(banco, {}, { senhaVazada: async () => true });
    await pedirCadastro(alvo);
    const res = await concluir(alvo).expect(400);
    expect(res.body.erro).toMatch(/vazamentos/);
  });

  it('consulta vazamentos enviando só 5 caracteres do hash', async () => {
    // SHA-1 de "password": 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    const buscar = vi.fn(async () => new Response('AAA:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:42\r\n'));
    vi.stubGlobal('fetch', buscar);
    expect(await consultarVazamentos('password')).toBe(true);
    expect(buscar).toHaveBeenCalledWith('https://api.pwnedpasswords.com/range/5BAA6', expect.anything());
    expect(await consultarVazamentos('outra senha')).toBe(false);
    // Linhas de enchimento do serviço vêm com contagem 0.
    vi.stubGlobal('fetch', async () => new Response('1E4C9B93F3F0682250B6CF8331B7EE68FD8:0'));
    expect(await consultarVazamentos('password')).toBe(false);
  });

  it('se o serviço de vazamentos cair, segue e registra', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('fora do ar'); });
    expect(await consultarVazamentos('password')).toBe(false);
    expect(eventos()).toEqual(['consulta_de_vazamentos_falhou']);
  });

  it('conta expira após 24 h sem uso; usar renova; visitante não tem esse limite', async () => {
    const agente = await cadastrar();
    await banco.query("UPDATE sessoes SET inativa_em = now() + interval '1 hour'");
    await agente.get('/api/auth/eu').expect(200);
    const { rows } = await banco.query("SELECT inativa_em > now() + interval '23 hours' AS renovou FROM sessoes");
    expect(rows[0].renovou).toBe(true);
    await banco.query("UPDATE sessoes SET inativa_em = now() - interval '1 second'");
    await agente.get('/api/auth/eu').expect(401);
    expect(eventos()).toContain('sessao_invalida');

    const { id } = await novoVisitante(app);
    expect((await banco.query('SELECT inativa_em FROM sessoes WHERE usuario_id = $1', [id])).rows[0].inativa_em).toBeNull();
  });

  it('entrar de novo encerra a sessão anterior do navegador', async () => {
    const agente = await cadastrar();
    await agente.post('/api/auth/login').send(ana).expect(200);
    expect((await banco.query('SELECT 1 FROM sessoes')).rowCount).toBe(1);
  });
});

describe('abuso do envio de e-mails', () => {
  it('não enche a caixa de ninguém: 5 por hora por endereço, em silêncio', async () => {
    for (let i = 0; i < 7; i++) await pedirCadastro(app).expect(202);
    expect(caixa).toHaveLength(5);
    await pedirCadastro(app, 'bia@exemplo.com').expect(202);
    expect(caixa).toHaveLength(6);
  });

  it('respeita a cota diária do provedor e o limite por IP', async () => {
    const alvo = appDeTeste(banco, { limites: { emails: 2 } }, { emailsPorDia: 1 });
    await pedirCadastro(alvo).expect(202);
    await pedirCadastro(alvo, 'bia@exemplo.com').expect(503);
    await pedirCadastro(alvo, 'cau@exemplo.com').expect(429);
    expect(eventos()).toContain('cota_de_emails_esgotada');
  });

  it('se o servidor de e-mail falhar, responde 503 sem registrar o endereço', async () => {
    const correio = async () => { throw Object.assign(new Error(`550 <${ana.email}> recusado`), { responseCode: 550 }); };
    await pedirCadastro(appDeTeste(banco, {}, { correio })).expect(503);
    expect(eventos()).toContain('envio_de_email_falhou');
    expect(registros.join()).not.toContain(ana.email);
  });

  it('o link usa o endereço configurado, não o Host do pedido', async () => {
    await pedirCadastro(app).set('Host', 'mau.exemplo').set('X-Forwarded-Host', 'mau.exemplo').expect(202);
    expect(caixa[0]!.texto).toContain('https://site.exemplo/#');
    expect(caixa[0]!.texto).not.toContain('mau.exemplo');
  });
});

describe('excluir conta', () => {
  it('exige a senha e apaga tudo', async () => {
    const agente = await cadastrar();
    await agente.post('/api/codigos').expect(201);
    await agente.post('/api/auth/excluir-conta').expect(400);
    await agente.post('/api/auth/excluir-conta').send({ senha: 'errada' }).expect(403);
    await agente.get('/api/auth/eu').expect(200);
    await agente.post('/api/auth/excluir-conta').send({ senha: ana.senha }).expect(204);
    for (const tabela of ['usuarios', 'sessoes', 'codigos', 'tentativas_login', 'tokens_email'])
      expect((await banco.query(`SELECT 1 FROM ${tabela}`)).rowCount).toBe(0);
  });

  it('visitante apaga sem senha, e só a si mesmo', async () => {
    const outro = await novoVisitante(app);
    const { agente } = await novoVisitante(app);
    await agente.post('/api/auth/excluir-conta').expect(204);
    await outro.agente.get('/api/auth/eu').expect(200);
  });
});

describe('A09 registro', () => {
  it('registra sucesso e falha de login sem dados pessoais nem segredos', async () => {
    await pedirCadastro(app);
    const token = ultimoToken();
    await concluir(app).expect(201);
    await tentar('senha-super-secreta');
    await tentar(ana.senha);
    expect(eventos()).toEqual(['cadastro_pedido', 'cadastro', 'login_recusado', 'login']);
    const tudo = registros.join('\n');
    for (const segredo of [ana.email, ana.senha, 'senha-super-secreta', 'sessao=', token]) expect(tudo).not.toContain(segredo);
  });

  it('não deixa forjar uma linha', () => {
    registrar('INFO', 'x', { campo: 'a\n{"evento":"falso"}' });
    expect(registros[0]).not.toContain('\n');
  });
});

describe('A10 condições excepcionais', () => {
  it('erro interno não vaza detalhes para quem pediu', async () => {
    const quebrado = { query: async () => { throw new Error('senha do banco: 123'); } } as unknown as Banco;
    const { body } = await request(appDeTeste(quebrado)).get('/api/saude').expect(500);
    expect(body).toEqual({ erro: 'Algo deu errado. Tente de novo.' });
    expect(eventos()).toEqual(['erro_interno']);
  });

  it('se o banco falhar ao conferir a sessão, nega o acesso', async () => {
    const quebrado = { query: async () => { throw new Error('caiu'); } } as unknown as Banco;
    await navegador(appDeTeste(quebrado)).get('/api/codigos').set('Cookie', 'sessao=abc').expect(500);
  });

  it('recusa corpo grande demais', async () => {
    await navegador(app).post('/api/auth/login').send({ email: 'a'.repeat(20_000) }).expect(413);
  });

  it('a fila de senhas roda 3 por vez, recusa o excesso e se recupera', async () => {
    let rodando = 0, pico = 0;
    const tarefa = () => comVaga(async () => {
      pico = Math.max(pico, ++rodando);
      await new Promise((r) => setTimeout(r, 2));
      rodando--;
    });
    const fim = await Promise.allSettled(Array.from({ length: 40 }, tarefa));
    expect(pico).toBe(3);
    expect(fim.filter((r) => r.status === 'rejected')).toHaveLength(7);
    await tarefa();
    await expect(comVaga(async () => { throw new Error('x'); })).rejects.toThrow('x');
    await tarefa();
  });
});
