# Segurança

Revisão feita com base no [OWASP Top 10:2025](https://owasp.org/Top10/2025/) e nos [OWASP Cheat Sheets](https://cheatsheetseries.owasp.org/). Os testes de ataque estão em `api/test`, principalmente em `seguranca.test.ts` e `segundo-fator.test.ts`.

Encontrou uma falha? Use **Security → Report a vulnerability** no GitHub em vez de abrir uma issue pública.

## O que está protegido

| Risco | O que o projeto faz |
|---|---|
| **A01** Controle de acesso | Toda rota nova exige login por padrão (`app.ts`). Consultas filtram pelo dono da sessão. Pedidos que alteram dados só são aceitos do próprio site (`Sec-Fetch-Site`, com `Origin` como reserva). Limite de pedidos por IP, compartilhado entre as cópias do app pelo Redis. |
| **A02** Configuração | Cabeçalhos de segurança. CSP que só aceita arquivos do próprio site, inclusive no mapa de ruas, que a API repassa. Em produção, o app não sobe com configuração faltando (publicar sem e-mail exige `CONTAS=nao`, que desliga as rotas de conta) ou sem TLS no banco e no e-mail. O usuário do banco não altera tabelas. |
| **A03** Cadeia de dependências | Versões travadas, pacotes sem scripts de instalação, auditoria e assinaturas no CI, Dependabot com 7 dias de espera. Imagem base do Docker fixada por digest. |
| **A04** Criptografia | Senhas com scrypt (N=2^15, r=8, p=3). Token de sessão de 256 bits, guardado só como hash. Segredo do segundo fator cifrado com AES-256-GCM, com a chave fora do banco. Respostas da API nunca ficam em cache. |
| **A05** Injeção | SQL só com parâmetros. Entradas validadas com Zod. O React escapa o que exibe. Os endereços dos serviços de mapa são fixos na configuração, e nenhum dado de quem usa escolhe para qual servidor a API liga (SSRF). |
| **A06** Design | Limites de negócio (100 códigos por usuário) aplicados com trava no banco. Limites por usuário para calcular viagens e para baixar o mapa. Testes de mau uso. |
| **A07** Autenticação | Senha de 15 a 128 caracteres, conferida contra vazamentos conhecidos. Bloqueio por conta a partir da 5ª falha (30 s, dobrando até 15 min), válido em todas as cópias do app. Segundo fator opcional por aplicativo (TOTP), com códigos de uso único e de reserva. Confirmação de e-mail e recuperação de senha por link de uso único, válido por 1 hora. Sessão encerrada no servidor ao sair. |
| **A08** Integridade | Ações do CI fixadas por commit e sem permissão de escrita. No contêiner, o app não consegue alterar o próprio código. |
| **A09** Registro | Eventos de segurança em JSON, sem senha, token, e-mail ou código. |
| **A10** Exceções | Tratamento de erro em um só lugar, sem detalhes para quem pediu. Transações desfeitas por inteiro. Fila limitada para o cálculo de senhas. Se um serviço de mapa falhar ou demorar, a viagem segue sem ruas. |

## Decisões conscientes

- **Sessão:** 7 dias no máximo e 24 horas sem uso para contas. É mais do que a OWASP sugere (15 a 30 minutos sem uso), porque o app não guarda nada valioso. Visitantes não têm o limite de 24 horas: a sessão é a única forma de voltarem aos seus códigos.
- **Consulta de vazamentos:** só os 5 primeiros caracteres do SHA-1 da senha vão para o Pwned Passwords. Se o serviço cair, o cadastro continua e a falha é registrada.
- **Bloqueio por conta:** alguém pode errar a senha de propósito para atrasar o login de outra pessoa, por até 15 minutos por vez. Quem já está logado não é afetado.
- **Localização:** arredondada no navegador para cerca de 1 km e arredondada de novo na API. Vai no corpo do pedido, nunca no endereço, e não é gravada nem registrada. A tela avisa disso antes do envio.
- **Serviços de mapa:** para mostrar as ruas, a API envia a posição arredondada ao OSRM e pede ao OpenFreeMap os pedaços do mapa por onde o pacote passa. Os dois veem o endereço do nosso servidor, e não o de quem usa, sem nome, código ou conta. As respostas ficam só na memória da API, sem ligação com usuários. Quem não quiser enviar a posição pode escolher a cidade.
- **Código de outra pessoa** recebe a mesma resposta de um código que não existe.
- **Redis fora do ar:** cada cópia volta a contar os pedidos sozinha. O limite afrouxa, mas o app não para. As proteções da conta ficam no PostgreSQL e não dependem dele.
- **Senha da conta dona do banco no Render:** o plano gratuito não tem um lugar separado para a migração, então ela fica nas configurações do mesmo serviço. O script a retira antes de iniciar o servidor, que só recebe a do usuário restrito. No Google Cloud, as duas ficam em contas separadas.
- **Compressão só nos arquivos do site.** Comprimir as respostas da API ajudaria a adivinhar segredos pelo tamanho (ataque BREACH).
- **E-mail em uso não é revelado:** cadastro e recuperação sempre respondem igual e sempre enviam um e-mail. Só o dono da caixa de entrada descobre se a conta existe.
- **Senha escolhida depois do link:** ninguém consegue preparar uma conta com o e-mail de outra pessoa e uma senha conhecida.
- **Token depois do `#` no link:** essa parte do endereço não chega ao servidor, então não aparece em registros.
- **Recuperar a senha não desliga o segundo fator.** Quem perder o celular e os códigos de reserva perde a conta.

## O que ainda falta

- **Passkeys**, mais resistentes a páginas falsas do que o código do aplicativo.
- **Troca do e-mail** da conta.
- **Alertas:** as buscas estão em [PUBLICACAO.md](PUBLICACAO.md), mas precisam ser criadas no Google Cloud.
