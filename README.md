# Rota do Carteiro

Simulador de rastreio: gere um código e acompanhe a viagem de um pacote de qualquer lugar do mundo até a sua cidade. É uma brincadeira, nenhum pacote é enviado, e o projeto não tem ligação com os Correios.

> Nome provisório. Projeto em construção.

## Etapas

- [x] Contas com confirmação de e-mail, recuperação de senha e verificação em duas etapas; visitante; geração de códigos
- [ ] Busca de cidades e cálculo da rota
- [ ] Mapa com o carteiro, velocidades (0.5x, 1x, 2x) e linha do tempo
- [ ] Publicação no Cloud Run ([preparada](PUBLICACAO.md)) e teste de carga com e sem Redis

## Stack

Node.js, TypeScript, Express 5, PostgreSQL, React, Tailwind CSS, Vite e Vitest.

## Como rodar

Precisa de Node.js 22.9+ e Docker.

```bash
npm install
cp api/.env.example api/.env
docker compose up -d --wait
npm run dev
```

Abra http://localhost:5173. As tabelas são criadas quando a API sobe. Os e-mails do app não saem da sua máquina: aparecem em http://localhost:8025.

Testes (usam o banco `rastreio_teste`, criado pelo Docker Compose):

```bash
npm test
```

## Arquitetura

Monólito modular. Cada módulo separa rota HTTP, regra de negócio e banco.

```text
api/src/modules/auth      contas, sessões, e-mails e segundo fator
api/src/modules/codigos   geração e listagem
api/src/shared            banco, migrações, erros, limites, e-mail e registro
api/migrations            SQL aplicado em ordem
web/src                   telas em React
```

## Segurança

Revisado com base no OWASP Top 10:2025. O que está protegido, as escolhas e o que ainda falta estão em [SECURITY.md](SECURITY.md).

## Decisões técnicas

- **Código único:** 12 caracteres sorteados com `crypto.randomInt` entre 32 (sem `0/O` e `1/I`). A chave primária no PostgreSQL barra repetições, mesmo com pedidos simultâneos; nesse caso, outro código é sorteado.
- **Sessão no banco:** o app não guarda login em memória, então qualquer cópia atende qualquer usuário. O banco guarda só o hash do token, e o cookie é `HttpOnly` e `SameSite=Strict`.
- **Senhas:** scrypt, com o mesmo tempo de resposta quando o e-mail não existe.
- **Limite de requisições:** ainda contado na memória de cada cópia. É o primeiro candidato a ir para o Redis.
