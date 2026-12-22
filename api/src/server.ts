import { criarApp } from './app.js';
import { limparExpirados } from './modules/auth/repositorio.js';
import { criarBanco } from './shared/banco.js';
import { lerConfig } from './shared/config.js';
import { migrar } from './shared/migrar.js';
import { registrar } from './shared/registro.js';

const config = lerConfig();
const banco = criarBanco(config.databaseUrl, config.poolMax);
await migrar(banco);

const limpar = () =>
  limparExpirados(banco).catch((erro: Error) => registrar('ERROR', 'limpeza_falhou', { mensagem: erro.message }));
await limpar();
setInterval(limpar, 60 * 60 * 1000).unref();

const servidor = criarApp(banco, config).listen(config.porta, (erro) => {
  if (erro) throw erro;
  registrar('INFO', 'app_iniciado', { porta: config.porta });
});
// Conexões lentas de propósito não ficam presas ocupando o servidor.
servidor.requestTimeout = 15_000;
servidor.headersTimeout = 10_000;

// Ao desligar uma cópia, termina o que está em andamento antes de sair.
for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, () => {
    registrar('INFO', 'app_encerrando');
    servidor.close(() => void banco.end());
  });
}
