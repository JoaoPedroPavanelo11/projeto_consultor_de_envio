import { z } from 'zod';

const LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]']);

const esquema = z
  .object({
    NODE_ENV: z.string().default('development'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'precisa ser uma URL postgres://' }),
    PORT: z.coerce.number().int().default(3000),
    TRUST_PROXY: z.coerce.number().int().min(0).optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).default(10),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    // Sem isto, todos os visitantes pareceriam ter o IP do proxy e dividiriam o mesmo limite.
    if (env.TRUST_PROXY === undefined) ctx.addIssue({ code: 'custom', path: ['TRUST_PROXY'], message: 'é obrigatória em produção' });
    const url = new URL(env.DATABASE_URL);
    if (!LOCAIS.has(url.hostname) && url.searchParams.get('sslmode') !== 'verify-full')
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'precisa de sslmode=verify-full em produção' });
  });

/** Configuração insegura ou incompleta impede o app de subir. */
export function lerConfig(origem: NodeJS.ProcessEnv = process.env) {
  const lido = esquema.safeParse(origem);
  // A mensagem não inclui os valores: DATABASE_URL contém a senha do banco.
  if (!lido.success) throw new Error(lido.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const env = lido.data;
  return {
    databaseUrl: env.DATABASE_URL,
    porta: env.PORT,
    trustProxy: env.TRUST_PROXY ?? 0,
    poolMax: env.DB_POOL_MAX,
    producao: env.NODE_ENV === 'production',
  };
}
