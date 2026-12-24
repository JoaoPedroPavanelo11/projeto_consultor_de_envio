import { fileURLToPath } from 'node:url';
import { criarApp } from './app.js';
import { consultarVazamentos } from './modules/auth/politica-de-senha.js';
import { limparExpirados } from './modules/auth/repositorio.js';
import { importarLugares } from './modules/lugares/importar.js';
import { consultarQuadros } from './modules/mapa/quadros.js';
import { consultarEstradas } from './modules/viagens/estradas.js';
import { criarBanco } from './shared/banco.js';
import { lerConfig } from './shared/config.js';
import { criarCorreio } from './shared/correio.js';
import { exigirMigrado, migrar } from './shared/migrar.js';
import { criarRedis } from './shared/redis.js';
import { registrar } from './shared/registro.js';

const config = lerConfig();
const banco = criarBanco(config.databaseUrl, config.poolMax);
if (config.producao) await exigirMigrado(banco);
else {
  await migrar(banco);
  await importarLugares(banco);
}

const limpar = () =>
  limparExpirados(banco).catch((erro: Error) => registrar('ERROR', 'limpeza_falhou', { mensagem: erro.message }));
await limpar();
setInterval(limpar, 60 * 60 * 1000).unref();

const redis = config.redisUrl ? criarRedis(config.redisUrl) : undefined;
const app = criarApp(
  {
    ...config,
    banco,
    correio: criarCorreio(config.smtpUrl, config.remetente),
    senhaVazada: consultarVazamentos,
    buscarEstrada: consultarEstradas(config.osrmUrl),
    buscarQuadro: consultarQuadros(config.mapaUrl),
  },
  { ...config, redis, pastaDoSite: config.producao ? fileURLToPath(new URL('../../web/dist', import.meta.url)) : undefined },
);
const servidor = app.listen(config.porta, (erro) => {
  if (erro) throw erro;
  registrar('INFO', 'app_iniciado', { porta: config.porta });
});
// Conexões lentas de propósito não ficam presas ocupando o servidor.
servidor.requestTimeout = 15_000;
servidor.headersTimeout = 10_000;
// O balanceador reaproveita conexões paradas. Se o Node fechasse antes (o padrão são 5 s), alguns pedidos virariam erro 502.
servidor.keepAliveTimeout = 120_000;

// Ao desligar uma cópia, termina o que está em andamento antes de sair.
for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, () => {
    registrar('INFO', 'app_encerrando');
    servidor.close(() => {
      redis?.destroy();
      void banco.end();
    });
  });
}
