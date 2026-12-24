import { createHash } from 'node:crypto';
import { z } from 'zod';

const LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]']);
type Ambiente = NodeJS.ProcessEnv;

const base = z.object({
  NODE_ENV: z.string().default('development'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'precisa ser uma URL postgres://' }),
});

const completo = base.extend({
  PORT: z.coerce.number().int().default(3000),
  TRUST_PROXY: z.coerce.number().int().min(0).optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(10),
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'precisa ser uma URL redis(s)://' }).optional(),
  APP_URL: z.url({ protocol: /^https?$/, error: 'precisa ser uma URL http(s)://' }).optional(),
  CONTAS: z.enum(['sim', 'nao'], { error: 'precisa ser sim ou nao' }).default('sim'),
  SMTP_URL: z.url({ protocol: /^smtps?$/, error: 'precisa ser uma URL smtp(s)://' }).optional(),
  EMAIL_REMETENTE: z.string().optional(),
  EMAILS_POR_DIA: z.coerce.number().int().min(1).default(300),
  OSRM_URL: z.url({ protocol: /^https?$/, error: 'precisa ser uma URL http(s)://' }).default('https://router.project-osrm.org'),
  MAPA_URL: z.url({ protocol: /^https?$/, error: 'precisa ser uma URL http(s)://' }).default('https://tiles.openfreemap.org/planet'),
  CHAVE_SEGREDOS: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'precisa ter 32 bytes em base64')
    .optional(),
});

type Problema = [variavel: string, mensagem: string];

function problemasDoBanco(url: string): Problema[] {
  const { hostname, searchParams } = new URL(url);
  const problemas: Problema[] = [];
  if (!LOCAIS.has(hostname) && searchParams.get('sslmode') !== 'verify-full') problemas.push(['DATABASE_URL', 'precisa de sslmode=verify-full em produção']);
  // O Neon oferece primeiro o endereço com PgBouncer, que recusa o tempo limite das consultas (statement_timeout).
  if (hostname.includes('-pooler.')) problemas.push(['DATABASE_URL', 'precisa ser a conexão direta, sem "-pooler" no endereço']);
  return problemas;
}

function problemasDeProducao(env: z.infer<typeof completo>): Problema[] {
  const problemas = problemasDoBanco(env.DATABASE_URL);
  // Sem TRUST_PROXY, todos pareceriam ter o IP do proxy e dividiriam o mesmo limite.
  const doEmail = env.CONTAS === 'sim' ? (['SMTP_URL', 'EMAIL_REMETENTE'] as const) : [];
  for (const nome of ['TRUST_PROXY', 'APP_URL', 'CHAVE_SEGREDOS', ...doEmail] as const)
    if (env[nome] === undefined) problemas.push([nome, 'é obrigatória em produção']);
  if (env.REDIS_URL && !env.REDIS_URL.startsWith('rediss://') && !LOCAIS.has(new URL(env.REDIS_URL).hostname))
    problemas.push(['REDIS_URL', 'precisa ser rediss:// em produção']);
  if (env.APP_URL && !env.APP_URL.startsWith('https://')) problemas.push(['APP_URL', 'precisa ser https:// em produção']);
  if (env.SMTP_URL && !env.SMTP_URL.startsWith('smtps://')) problemas.push(['SMTP_URL', 'precisa ser smtps:// em produção']);
  return problemas;
}

/** As mensagens nunca incluem os valores: algumas variáveis contêm senhas. */
function ler<T extends z.ZodType>(esquema: T, origem: Ambiente, emProducao: (env: z.infer<T>) => Problema[]): z.infer<T> {
  const lido = esquema.safeParse(origem);
  const problemas: Problema[] = lido.success
    ? origem.NODE_ENV === 'production' ? emProducao(lido.data) : []
    : lido.error.issues.map((i) => [i.path.join('.'), i.message]);
  if (problemas.length) throw new Error(`Configuração inválida. ${problemas.map((p) => p.join(' ')).join('; ')}`);
  return lido.data!;
}

/** Configuração insegura ou incompleta impede o app de subir. */
export function lerConfig(origem: Ambiente = process.env) {
  const env = ler(completo, origem, problemasDeProducao);
  return {
    producao: env.NODE_ENV === 'production',
    databaseUrl: env.DATABASE_URL,
    porta: env.PORT,
    trustProxy: env.TRUST_PROXY ?? 0,
    poolMax: env.DB_POOL_MAX,
    redisUrl: env.REDIS_URL,
    urlDoSite: new URL(env.APP_URL ?? 'http://localhost:5173').origin,
    contas: env.CONTAS === 'sim',
    smtpUrl: env.SMTP_URL ?? 'smtp://localhost:1025',
    remetente: env.EMAIL_REMETENTE ?? 'Rota do Carteiro <nao-responda@localhost>',
    emailsPorDia: env.EMAILS_POR_DIA,
    osrmUrl: env.OSRM_URL.replace(/\/$/, ''),
    mapaUrl: env.MAPA_URL,
    // A chave fixa só existe fora de produção, onde a variável é obrigatória.
    chaveSegredos: env.CHAVE_SEGREDOS ? Buffer.from(env.CHAVE_SEGREDOS, 'base64') : createHash('sha256').update('desenvolvimento').digest(),
  };
}

/** Para a migração, que só precisa do banco. */
export const lerUrlDoBanco = (origem: Ambiente = process.env) => ler(base, origem, (env) => problemasDoBanco(env.DATABASE_URL)).DATABASE_URL;
