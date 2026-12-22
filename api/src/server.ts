import { criarApp } from './app.js';
import { limparExpirados } from './modules/auth/repositorio.js';
import { criarBanco } from './shared/banco.js';
import { lerConfig } from './shared/config.js';
import { migrar } from './shared/migrar.js';

const config = lerConfig();
const banco = criarBanco(config.databaseUrl, config.poolMax);
await migrar(banco);
await limparExpirados(banco);

const servidor = criarApp(banco, config).listen(config.porta, (erro) => {
  if (erro) throw erro;
  console.log(`API em http://localhost:${config.porta}`);
});

// Ao desligar uma cópia, termina o que está em andamento antes de sair.
for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, () => servidor.close(() => void banco.end()));
}
