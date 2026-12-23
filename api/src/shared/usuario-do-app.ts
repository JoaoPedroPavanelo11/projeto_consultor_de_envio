import { emTransacao, type Banco } from './banco.js';

/** Dados que só a migração escreve. */
const SO_LEITURA = 'migracoes, dados_importados, estados, cidades, nomes_de_cidade';

/**
 * Cria o usuário que o app usa em produção: lê e grava linhas, mas não cria, altera nem
 * apaga tabelas. Rodar de novo atualiza a senha e as permissões.
 */
export async function prepararUsuarioDoApp(banco: Banco, urlDoApp: string): Promise<void> {
  const { username, password } = new URL(urlDoApp);
  await emTransacao(banco, async (tx) => {
    const { rows: [papel] } = await tx.query<{ dona: boolean; existe: boolean }>(
      'SELECT current_user = $1 AS dona, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS existe', [decodeURIComponent(username)]);
    // Sem isto, um engano na configuração tiraria permissões da própria conta dona.
    if (!username || !password || papel!.dona) throw new Error('A URL do app precisa ter um usuário próprio, com senha, diferente da conta dona.');
    // Nomes e senhas não podem ser parâmetros nestes comandos.
    const usuario = tx.escapeIdentifier(decodeURIComponent(username));
    const senha = tx.escapeLiteral(decodeURIComponent(password));
    await tx.query(`${papel!.existe ? 'ALTER' : 'CREATE'} ROLE ${usuario} LOGIN PASSWORD ${senha}`);
    await tx.query(`GRANT USAGE ON SCHEMA public TO ${usuario}`);
    await tx.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${usuario}`);
    await tx.query(`REVOKE INSERT, UPDATE, DELETE ON ${SO_LEITURA} FROM ${usuario}`);
  });
}
