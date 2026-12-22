import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.string().default('development'),
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(3000),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(10),
});

export function lerConfig() {
  const env = esquema.parse(process.env);
  return {
    databaseUrl: env.DATABASE_URL,
    porta: env.PORT,
    trustProxy: env.TRUST_PROXY,
    poolMax: env.DB_POOL_MAX,
    producao: env.NODE_ENV === 'production',
  };
}
