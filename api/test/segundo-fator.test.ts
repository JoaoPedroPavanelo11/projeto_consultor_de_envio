import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { base32, codigoDoPasso, conferirTotp, passoAtual } from '../src/modules/auth/totp.js';
import type { Banco } from '../src/shared/banco.js';
import { cifrar, decifrar } from '../src/shared/cifra.js';
import { ana, appDeTeste, caixa, limpar, navegador, novaConta, novoVisitante, prepararBanco, ultimoToken, type App } from './apoio.js';

let banco: Banco;
let app: App;

beforeAll(async () => {
  banco = await prepararBanco();
  app = appDeTeste(banco);
});
beforeEach(() => limpar(banco));
afterAll(() => banco.end());

const deBase32 = (texto: string) => {
  const bits = [...texto].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
};
const entrar = (codigo?: string) => navegador(app).post('/api/auth/login').send({ ...ana, codigo });

/** Conta com 2FA ativo. "codigo(d)" dá o código de d passos à frente. */
async function contaCom2fa() {
  const { agente, id } = await novaConta(app);
  const { body } = await agente.post('/api/auth/2fa/iniciar').send({ senha: ana.senha }).expect(200);
  const segredo = deBase32(body.segredo);
  const codigo = (d = 0) => codigoDoPasso(segredo, passoAtual() + d);
  const ativado = await agente.post('/api/auth/2fa/ativar').send({ codigo: codigo(-1) }).expect(200);
  return { agente, id, codigo, reserva: ativado.body.codigosReserva as string[] };
}

describe('algoritmo', () => {
  it('bate com os exemplos oficiais da RFC 6238', () => {
    const segredo = Buffer.from('12345678901234567890');
    expect(base32(segredo)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    for (const [segundos, codigo] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const)
      expect(codigoDoPasso(segredo, passoAtual(segundos * 1000))).toBe(codigo);
  });

  it('aceita 30 s de diferença no relógio, não mais', () => {
    const segredo = Buffer.alloc(20, 1), agora = 1_800_000_000_000, passo = passoAtual(agora);
    for (const d of [-1, 0, 1]) expect(conferirTotp(segredo, codigoDoPasso(segredo, passo + d), agora)).toBe(passo + d);
    for (const d of [-2, 2]) expect(conferirTotp(segredo, codigoDoPasso(segredo, passo + d), agora)).toBeNull();
  });

  it('a cifra detecta alteração e troca de dono', () => {
    const chave = Buffer.alloc(32, 1), pacote = cifrar(chave, Buffer.from('segredo'), 'ana');
    expect(decifrar(chave, pacote, 'ana').toString()).toBe('segredo');
    expect(() => decifrar(chave, pacote, 'bia')).toThrow();
    pacote[pacote.length - 1]! ^= 1;
    expect(() => decifrar(chave, pacote, 'ana')).toThrow();
  });
});

describe('verificação em duas etapas', () => {
  it('sem o código, a senha certa não abre sessão', async () => {
    const { codigo } = await contaCom2fa();
    const res = await entrar().expect(200);
    expect(res.body).toEqual({ precisaCodigo: true });
    expect(res.headers['set-cookie']).toBeUndefined();
    const { body } = await entrar(codigo()).expect(200);
    expect(body.usuario.segundoFator).toBe(true);
  });

  it('cada código serve uma vez, mesmo em pedidos simultâneos', async () => {
    const { codigo } = await contaCom2fa();
    await entrar(codigo(-1)).expect(403); // já usado para ativar
    const agora = codigo();
    const status = (await Promise.all([entrar(agora), entrar(agora)])).map((r) => r.status);
    expect(status.sort()).toEqual([200, 403]);
  });

  it('código de reserva entra uma vez, com ou sem traços', async () => {
    const { reserva } = await contaCom2fa();
    expect(new Set(reserva).size).toBe(10);
    await entrar(reserva[0]!).expect(200);
    await entrar(reserva[0]!).expect(403);
    await entrar(reserva[1]!.toLowerCase().replaceAll('-', ' ')).expect(200);
  });

  it('acertar a senha não zera os erros de código; bloqueia e avisa o dono uma vez', async () => {
    const { codigo } = await contaCom2fa();
    for (let i = 0; i < 5; i++) {
      await entrar('000000').expect(403);
      await entrar().expect(200);
    }
    await entrar(codigo()).expect(429);
    await entrar(codigo()).expect(429);
    expect(caixa.filter((m) => m.assunto === 'Tentativas de entrar na sua conta')).toHaveLength(1);
  });

  it('ativar exige senha e um código válido, e encerra as outras sessões', async () => {
    const { agente } = await novaConta(app);
    const outro = navegador(app);
    await outro.post('/api/auth/login').send(ana);
    await agente.post('/api/auth/2fa/ativar').send({ codigo: '123456' }).expect(409);
    await agente.post('/api/auth/2fa/iniciar').send({ senha: 'errada' }).expect(403);
    const { body } = await agente.post('/api/auth/2fa/iniciar').send({ senha: ana.senha });
    await agente.post('/api/auth/2fa/ativar').send({ codigo: 'abcdef' }).expect(400);
    await entrar().expect(200).expect(({ body: b }) => expect(b).not.toHaveProperty('precisaCodigo'));
    await agente.post('/api/auth/2fa/ativar').send({ codigo: codigoDoPasso(deBase32(body.segredo), passoAtual()) }).expect(200);
    await agente.get('/api/auth/eu').expect(200);
    await outro.get('/api/auth/eu').expect(401);
    expect(caixa.at(-1)!.assunto).toBe('Verificação em duas etapas ativada');
    // Com 2FA ativo, ninguém substitui o segredo.
    await agente.post('/api/auth/2fa/iniciar').send({ senha: ana.senha }).expect(409);
  });

  it('desativar exige senha e código', async () => {
    const { agente, codigo } = await contaCom2fa();
    const desativar = (senha: string, c: string) => agente.post('/api/auth/2fa/desativar').send({ senha, codigo: c });
    await desativar('errada', codigo()).expect(403);
    await desativar(ana.senha, '000000').expect(403);
    await desativar(ana.senha, codigo()).expect(204);
    await entrar().expect(200).expect(({ body }) => expect(body.usuario.segundoFator).toBe(false));
    expect((await banco.query('SELECT 1 FROM codigos_reserva')).rowCount).toBe(0);
  });

  it('recuperar a senha não pula o segundo fator', async () => {
    await contaCom2fa();
    await navegador(app).post('/api/auth/senha/esqueci').send({ email: ana.email });
    await navegador(app).post('/api/auth/senha/redefinir').send({ token: ultimoToken(), senha: 'capivara de bicicleta' }).expect(204);
    const { body } = await navegador(app).post('/api/auth/login').send({ email: ana.email, senha: 'capivara de bicicleta' }).expect(200);
    expect(body).toEqual({ precisaCodigo: true });
  });

  it('o segredo fica cifrado no banco', async () => {
    const { agente } = await novaConta(app);
    const { body } = await agente.post('/api/auth/2fa/iniciar').send({ senha: ana.senha });
    const { rows } = await banco.query('SELECT totp_segredo FROM usuarios');
    expect(rows[0].totp_segredo.includes(deBase32(body.segredo))).toBe(false);
  });

  it('não existe para visitante', async () => {
    const { agente } = await novoVisitante(app);
    await agente.post('/api/auth/2fa/iniciar').send({ senha: 'x' }).expect(403);
  });
});
