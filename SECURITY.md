# Segurança

Revisão feita com base no [OWASP Top 10:2025](https://owasp.org/Top10/2025/) e nos [OWASP Cheat Sheets](https://cheatsheetseries.owasp.org/). Os testes de ataque estão em `api/test/seguranca.test.ts`.

Encontrou uma falha? Use **Security → Report a vulnerability** no GitHub em vez de abrir uma issue pública.

## O que está protegido

| Risco | O que o projeto faz |
|---|---|
| **A01** Controle de acesso | Toda rota nova exige login por padrão (`app.ts`). Consultas filtram pelo dono da sessão. Pedidos que alteram dados só são aceitos do próprio site (`Sec-Fetch-Site`, com `Origin` como reserva). Limite de pedidos por IP. |
| **A02** Configuração | Cabeçalhos de segurança. Em produção, o app não sobe sem `TRUST_PROXY` e sem TLS verificado no banco. |
| **A03** Cadeia de dependências | Versões travadas, pacotes sem scripts de instalação, auditoria e assinaturas no CI, Dependabot com 7 dias de espera. |
| **A04** Criptografia | Senhas com scrypt (N=2^15, r=8, p=3). Token de sessão de 256 bits, guardado só como hash. Respostas da API nunca ficam em cache. |
| **A05** Injeção | SQL só com parâmetros. Entradas validadas com Zod. O React escapa o que exibe. |
| **A06** Design | Limites de negócio (100 códigos por usuário) aplicados com trava no banco. Testes de mau uso. |
| **A07** Autenticação | Senha de 15 a 128 caracteres, conferida contra vazamentos conhecidos. Bloqueio por conta a partir da 5ª falha (30 s, dobrando até 15 min), válido em todas as cópias do app. Sessão encerrada no servidor ao sair. |
| **A08** Integridade | Ações do CI fixadas por commit e sem permissão de escrita. |
| **A09** Registro | Eventos de segurança em JSON, sem senha, token, e-mail ou código. |
| **A10** Exceções | Tratamento de erro em um só lugar, sem detalhes para quem pediu. Transações desfeitas por inteiro. Fila limitada para o cálculo de senhas. |

## Decisões conscientes

- **Sessão:** 7 dias no máximo e 24 horas sem uso para contas. É mais do que a OWASP sugere (15 a 30 minutos sem uso), porque o app não guarda nada valioso. Visitantes não têm o limite de 24 horas: a sessão é a única forma de voltarem aos seus códigos.
- **Consulta de vazamentos:** só os 5 primeiros caracteres do SHA-1 da senha vão para o Pwned Passwords. Se o serviço cair, o cadastro continua e a falha é registrada.
- **Bloqueio por conta:** alguém pode errar a senha de propósito para atrasar o login de outra pessoa, por até 15 minutos por vez. Quem já está logado não é afetado.

## O que ainda falta

- **Sem envio de e-mail:** não há confirmação de e-mail nem recuperação de senha, e o cadastro revela se um e-mail já tem conta.
- **Sem segundo fator** nem troca de senha.
- **Limites por IP** contam em cada cópia do app, até a entrada do Redis.
- **Na publicação:** CSP do site com o mapa, segredos no Secret Manager, usuário do banco sem permissão de alterar tabelas, teto de cópias e alertas sobre os registros.
