// Comando separado (node dist/migrar.js): usa a conta dona das tabelas, que o app não conhece.
import { importarLugares } from './modules/lugares/importar.js';
import { criarBanco } from './shared/banco.js';
import { lerUrlDoBanco } from './shared/config.js';
import { migrar } from './shared/migrar.js';

const banco = criarBanco(lerUrlDoBanco(), 1);
try {
  await migrar(banco);
  if (await importarLugares(banco)) console.log('Lugares carregados.');
  console.log('Banco atualizado.');
} finally {
  await banco.end();
}
