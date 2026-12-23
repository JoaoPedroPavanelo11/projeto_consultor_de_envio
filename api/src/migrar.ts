// Comando separado (node dist/migrar.js): usa a conta dona das tabelas, que o app não conhece.
import { importarLugares } from './modules/lugares/importar.js';
import { criarBanco } from './shared/banco.js';
import { lerUrlDoBanco } from './shared/config.js';
import { migrar } from './shared/migrar.js';
import { prepararUsuarioDoApp } from './shared/usuario-do-app.js';

const banco = criarBanco(lerUrlDoBanco(), 1);
try {
  await migrar(banco);
  if (await importarLugares(banco)) console.log('Lugares carregados.');
  if (process.env.DATABASE_URL_DO_APP) {
    await prepararUsuarioDoApp(banco, lerUrlDoBanco({ ...process.env, DATABASE_URL: process.env.DATABASE_URL_DO_APP }));
    console.log('Usuário do app pronto.');
  }
  console.log('Banco atualizado.');
} finally {
  await banco.end();
}
