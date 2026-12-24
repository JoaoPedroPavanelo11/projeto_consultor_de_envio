# Rota do Carteiro

Gere um código, escolha de onde o pacote sai e veja o carteiro trazê-lo até você: de caminhão, avião ou navio, e a pé nos últimos quilômetros. O mapa mostra a rua, a cidade, o estado e o país em que ele está. Qualquer cidade do mundo, em uma viagem de 2 minutos.

![Viagem simulada de Lyon até São Paulo, com o carteiro no mapa de ruas](docs/viagem.gif)

É uma simulação: nenhum pacote é enviado, e o projeto não tem ligação com os Correios.

## O que dá para fazer

- Entrar como visitante, sem cadastro, ou criar uma conta com confirmação de e-mail, recuperação de senha e verificação em duas etapas. Na publicação, as contas são opcionais: sem servidor de e-mail, o site aceita só visitantes.
- Gerar códigos únicos de 12 caracteres. Só quem gerou consegue localizar.
- Escolher a origem entre 165 mil cidades. O destino é a localização atual, ou uma cidade, se a pessoa não quiser compartilhar a posição.
- Mandar por **expresso** (avião, em dias) ou **econômico** (navio, em semanas). A rota muda de verdade.
- Ver, durante a viagem, a rua atual e a próxima, a velocidade, a altitude do avião, o lugar sobrevoado e a hora no local.
- Ler o histórico com data e hora no fuso de cada lugar, e todas as cidades, estados e países do caminho.
- Acompanhar a viagem em 0,5x, 1x ou 2x, pausar, voltar no tempo e clicar em qualquer etapa da linha do tempo.

| Na rua | No ar |
|---|---|
| ![Caminhão nas ruas de Lyon, com a placa da rua atual e da próxima](docs/ruas.jpg) | ![Avião sobre o Marrocos, com velocidade e altitude](docs/voo.jpg) |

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

As ruas vêm de serviços públicos na internet. Sem conexão, o app funciona igual, com o caminhão em linha reta e sem o desenho das ruas.

Testes (não dependem desses serviços; usam o banco `rastreio_teste` e o Redis do Docker Compose):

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
api/src/modules/viagens   rota, ruas, lugares do caminho e simulação
api/src/modules/mapa      repassa o mapa de ruas, com memória própria
api/src/shared            banco, migrações, erros, limites, e-mail e registro
api/dados                 cidades, aeroportos, portos, rotas de navio e regiões, com os scripts que os geram
api/carga                 teste de carga
web/src/telas             telas em React
web/src/mapa              câmera, ruas e desenho do mapa em canvas
```

## Como funciona

- **Código único.** 12 caracteres sorteados com `crypto.randomInt` entre 32 (sem `0/O` e `1/I`). A chave primária no PostgreSQL barra repetições, mesmo com pedidos simultâneos; nesse caso, outro código é sorteado.
- **Rota.** Cidades próximas são ligadas por terra. Nas outras, o algoritmo de Dijkstra escolhe os aeroportos entre 1.146, somando voo, espera e trecho até a cidade. Um mapa de bits de terra e mar evita caminhão em cima da água. No econômico, o custo por quilômetro toma o lugar das horas, e a rota passa por 153 portos. Uma rota leva cerca de 1,4 ms.
- **Navios.** Os 11.628 caminhos entre portos foram calculados antes, contornando os continentes e usando os canais de Suez e do Panamá. O app só lê o resultado.
- **Ruas.** O trajeto por terra vem do [OSRM](https://project-osrm.org), com o nome de cada rua. A API respeita o limite de 1 consulta por segundo do servidor público, guarda as respostas na memória e, se ele falhar, segue em linha reta.
- **Cidades do caminho.** A API tira amostras do trajeto e pergunta ao PostgreSQL, em uma consulta só, a cidade de cada ponto. Do alto, valem só as grandes.
- **Tempo.** Em escala real, o voo tomaria a animação inteira. A duração de cada etapa cresce com a raiz quadrada das horas, e a soma dá sempre 120 segundos. A animação sai devagar da rua, acelera na estrada e afasta o mapa junto.
- **Busca de cidades.** Aceita nomes sem acento e em outras línguas ("London" e "Londres"), com índice no PostgreSQL.
- **Cidade de quem recebe.** Nas metrópoles, o centro mais próximo nem sempre é o da cidade certa. O cálculo considera o tamanho estimado da mancha urbana.
- **Mapa.** Desenhado em canvas. De longe, um globo feito com d3-geo e arquivos do próprio site. De perto, ruas do OpenStreetMap em formato vetorial, que a API busca no [OpenFreeMap](https://openfreemap.org) e repassa. O navegador só fala com o próprio site, e não há chave de API para vazar.

## Redis e teste de carga

O Redis guarda só o limite de pedidos por IP, para que várias cópias da API dividam a mesma contagem. Se ele cair, cada cópia volta a contar sozinha.

50 conexões por rota, com app, banco e gerador de carga na mesma máquina de 4 núcleos:

| Pedidos por segundo | Sem Redis | Com Redis |
|---|---:|---:|
| Listar códigos | 2.907 | 2.621 |
| Buscar cidade | 800 | 760 |
| Calcular viagem | 186 | 187 |

Não houve falhas. O Redis não deixou nada mais rápido, e por isso não é usado como cache. O que ajudou foi melhorar o cálculo e as consultas: quando isso foi feito, a busca passou de 442 para 662 pedidos por segundo, e a viagem, de 313 para 410. Depois a viagem ficou mais pesada, porque passou a descobrir todas as cidades do caminho.

O teste não inclui os serviços de rotas e de mapas, que são de terceiros. Com eles, uma viagem nova leva de 1 a 3 segundos para ser calculada, quase tudo esperando a vez de consultar as ruas.

Os números servem para comparar versões, não para prever a produção.

```bash
npm run carga -w api
```

## Segurança e privacidade

Revisado com base no OWASP Top 10:2025. As proteções, as escolhas e o que falta estão em [SECURITY.md](SECURITY.md).

A posição é arredondada no navegador para cerca de 1 km. Ela vai para a API só para calcular a rota e não é gravada nem registrada. Para achar as ruas, a API envia essa posição arredondada ao OSRM, sem dizer de quem é.

## Publicação

O preparo para o Render (gratuito) e para o Google Cloud Run está em [PUBLICACAO.md](PUBLICACAO.md).

## Dados

- Cidades: [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), com nomes traduzidos e bairros removidos. Municípios do Brasil: IBGE.
- Aeroportos: [OurAirports](https://ourairports.com), domínio público.
- Ruas e trajetos: © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/). Mapa de ruas: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org). Trajetos: servidor de demonstração do [OSRM](https://project-osrm.org), só para uso não comercial.
- Globo, mares e nomes de estados: [Natural Earth](https://www.naturalearthdata.com), domínio público.
