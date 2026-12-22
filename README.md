# Rota do Carteiro

Gere um código, escolha de onde o pacote sai e veja o carteiro trazê-lo até você: de caminhão, avião ou barco, e a pé nos últimos quilômetros. Qualquer cidade do mundo, em uma viagem de 2 minutos.

![Viagem simulada de Tóquio até São Paulo, com o carteiro no mapa](docs/viagem.gif)

É uma simulação: nenhum pacote é enviado, e o projeto não tem ligação com os Correios.

## O que dá para fazer

- Entrar como visitante, sem cadastro, ou criar uma conta com confirmação de e-mail, recuperação de senha e verificação em duas etapas.
- Gerar códigos únicos de 12 caracteres. Só quem gerou consegue localizar.
- Escolher a origem entre 165 mil cidades. O destino é a localização atual, ou uma cidade, se a pessoa não quiser compartilhar a posição.
- Acompanhar a viagem em 0,5x, 1x ou 2x, pausar, voltar no tempo e clicar em qualquer etapa da linha do tempo.

| Início | Meus códigos |
|---|---|
| ![Página inicial com um globo](docs/inicio.jpg) | ![Códigos em etiquetas de bagagem](docs/codigos.jpg) |

## Como rodar

Precisa de Node.js 22.9+ e Docker.

```bash
npm install
```
```bash
cp api/.env.example api/.env
```
```bash
docker compose up -d --wait
```
```bash
npm run dev
```

Abra http://localhost:5173. Na primeira vez, a API cria as tabelas e carrega as cidades, o que leva uns 15 segundos. Os e-mails do app não saem da sua máquina: aparecem em http://localhost:8025.

Testes (usam o banco `rastreio_teste` e o Redis do Docker Compose):

```bash
npm test
```

## Stack

Node.js, TypeScript, Express 5, PostgreSQL, Redis, React, Tailwind CSS, d3-geo, Vite, Vitest, Docker e GitHub Actions.

## Arquitetura

Monólito modular: um processo só, com módulos que separam rota HTTP, regra de negócio e banco. A API não guarda estado entre pedidos, então dá para subir várias cópias atrás de um balanceador.

```text
api/src/modules/auth      contas, sessões, e-mails e segundo fator
api/src/modules/codigos   geração e listagem
api/src/modules/lugares   busca de cidades e importação dos dados
api/src/modules/viagens   cálculo da rota e da simulação
api/src/shared            banco, migrações, erros, limites, e-mail e registro
api/dados                 cidades, aeroportos e mapa de terra e mar, com o script que os gera
api/carga                 teste de carga
web/src/telas             telas em React
web/src/mapa              câmera e desenho do mapa em canvas
```

## Como funciona

- **Código único.** 12 caracteres sorteados com `crypto.randomInt` entre 32 (sem `0/O` e `1/I`). A chave primária no PostgreSQL barra repetições, mesmo com pedidos simultâneos; nesse caso, outro código é sorteado.
- **Rota.** Cidades próximas são ligadas por terra. Nas outras, o algoritmo de Dijkstra escolhe os aeroportos entre 1.146, somando voo, espera e trecho até a cidade. Um mapa de bits de terra e mar evita caminhão em cima da água. Uma rota leva cerca de 1,3 ms.
- **Tempo.** Em escala real, o voo tomaria a animação inteira. A duração de cada etapa cresce com a raiz quadrada das horas, e a soma dá sempre 120 segundos.
- **Busca de cidades.** Aceita nomes sem acento e em outras línguas ("London" e "Londres"), com índice no PostgreSQL.
- **Cidade de quem recebe.** Nas metrópoles, o centro mais próximo nem sempre é o da cidade certa. O cálculo considera o tamanho estimado da mancha urbana.
- **Mapa.** Desenhado em canvas com d3-geo, a partir de arquivos do próprio site. Nenhum servidor de mapas fica sabendo onde a pessoa está, e não há chave de API para vazar. Em troca, não há ruas.

## Redis e teste de carga

O Redis guarda só o limite de pedidos por IP, para que várias cópias da API dividam a mesma contagem. Se ele cair, cada cópia volta a contar sozinha.

50 conexões por rota, com app, banco e gerador de carga na mesma máquina de 4 núcleos:

| Pedidos por segundo | Sem Redis | Com Redis |
|---|---:|---:|
| Listar códigos | 2.121 | 1.914 |
| Buscar cidade | 548 | 560 |
| Calcular viagem | 314 | 328 |

Não houve falhas, e as diferenças entre as colunas cabem na variação de uma medição para outra: o Redis não deixou nada mais rápido, e por isso não é usado como cache. O que ajudou foi melhorar o cálculo e as consultas. No mesmo teste, a busca foi de 442 para 662 pedidos por segundo, e a viagem, de 313 para 410. Depois a viagem passou a trazer também as cidades vizinhas, para o mapa, e gastou parte desse ganho.

Os números servem para comparar versões, não para prever a produção.

```bash
npm run carga -w api
```

## Segurança e privacidade

Revisado com base no OWASP Top 10:2025. As proteções, as escolhas e o que falta estão em [SECURITY.md](SECURITY.md).

A posição é arredondada no navegador para cerca de 1 km. Ela vai para a API só para calcular a rota e não é gravada nem registrada.

## Publicação

O preparo para o Google Cloud Run está em [PUBLICACAO.md](PUBLICACAO.md).

## Dados

- Cidades: [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), com nomes traduzidos e bairros removidos. Municípios do Brasil: IBGE.
- Aeroportos: [OurAirports](https://ourairports.com), domínio público.
- Mapa e nomes de estados: [Natural Earth](https://www.naturalearthdata.com), domínio público.
