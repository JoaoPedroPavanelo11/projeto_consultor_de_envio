# Publicação

O site e a API vão juntos em uma imagem Docker, no **Google Cloud Run**, com o banco no **Neon**. Tudo roda pelo navegador, no Cloud Shell do Google: não precisa instalar nada.

> Os scripts foram ensaiados com um banco local e um `gcloud` simulado, e o CI testa a imagem, a migração e o usuário restrito. Eles ainda não rodaram em uma conta real do Google Cloud.

**Custo:** os planos gratuitos do [Neon](https://neon.com/docs/introduction/plans) e do [Cloud Run](https://cloud.google.com/run/pricing) cobrem um site de portfólio com poucas visitas, mas o Google exige um cartão. Quem limita o gasto é o teto de cópias do app (`MAX_COPIAS`).

**Senhas:** nunca coloque senhas ou URLs de banco neste repositório, em issues ou em conversas. O script pede cada uma na tela e guarda direto no Secret Manager.

## Preparação (uma vez)

### 1. Banco

Crie um projeto no [Neon](https://console.neon.tech) com **Postgres 16** e região **AWS South America (São Paulo)**. Em **Connect**, copie a URL e guarde em um gerenciador de senhas.

### 2. E-mail (opcional)

O e-mail só serve para criar contas e recuperar senhas. Sem ele, o site vai ao ar **só com a entrada como visitante**: os botões de conta somem, as rotas de conta da API respondem 404, e o resto funciona igual. Para publicar assim, pule este passo e aperte Enter quando o script pedir o Gmail. Para ligar as contas depois, faça este passo e rode os dois scripts de novo.

Crie uma conta Gmail só para o projeto, ative a verificação em duas etapas e gere uma **[senha de app](https://myaccount.google.com/apppasswords)**. O app envia no máximo 300 e-mails por dia (`EMAILS_POR_DIA`).

Para usar outro provedor SMTP com TLS direto (porta 465), crie o segredo `smtp-url` antes do passo 4, com `smtps://usuario:senha@servidor:465`. O `@` do usuário vira `%40`. Na publicação, informe também `EMAIL_REMETENTE='Nome <endereco@exemplo.com>'`.

### 3. Google Cloud

No [console](https://console.cloud.google.com), crie um projeto e ligue o faturamento nele. Em **Faturamento → Orçamentos e alertas**, crie um orçamento baixo com aviso por e-mail. O alerta **não** interrompe a cobrança.

### 4. Preparo automático

Abra o [Cloud Shell](https://shell.cloud.google.com) e rode, trocando `meu-projeto` pelo ID do seu projeto:

```bash
git clone https://github.com/JoaoPedroPavanelo11/projeto_consultor_de_envio.git && cd projeto_consultor_de_envio
```
```bash
export PROJETO=meu-projeto
```
```bash
./deploy/preparar.sh
```

Ele ativa os serviços, cria uma conta para o app e outra para a migração, pede a URL do Neon e, se você quiser contas, a senha de app do Gmail, gera as outras senhas e dá a cada conta acesso só aos segredos que ela usa. Se parar no meio, rode de novo.

Se o segredo `chave-segredos` for perdido ou trocado, quem ativou a verificação em duas etapas só entra com um código de reserva.

## Publicar

```bash
./deploy/publicar.sh
```

O script constrói a imagem, migra o banco, carrega as 165 mil cidades (uns 90 MB), cria o usuário restrito que o app usa e publica. No fim, ele mostra o endereço do site. Para publicar uma versão nova, rode `git pull` e o mesmo comando.

## Opcionais

- **Mais cópias do app:** o servidor público de trajetos (OSRM) aceita 1 consulta por segundo e só uso não comercial. Cada cópia controla esse ritmo sozinha, então o script publica **uma cópia só**. Para ter mais, ou para uso comercial, [suba um OSRM próprio](https://github.com/Project-OSRM/osrm-backend) e publique com `OSRM_URL=https://endereco`; o teto passa a ser de 3 cópias.
- **Redis:** só faz diferença com mais de uma cópia, para que todas dividam os limites por IP. Crie um banco no Upstash, guarde a URL `rediss://` no segredo `redis-url`, dê acesso a ele para a conta `rastreio-app` e publique com `COM_REDIS=sim`.
- **Outro mapa de ruas:** qualquer servidor no formato OpenMapTiles serve, com `MAPA_URL=https://endereco`.

Se o OSRM ou o OpenFreeMap sair do ar, o site continua funcionando sem as ruas.

## Depois de publicar

1. Abra o site, entre como visitante e acompanhe uma viagem até o fim. Se configurou o e-mail, crie uma conta e confira se a mensagem chega.
2. Confira se o IP nos registros é o seu, e não o de um proxy. Se não for, os limites por IP não funcionam.
3. Crie um alerta no **Cloud Logging** para cada busca abaixo:

| O que indica | Busca |
|---|---|
| Erro no app | `jsonPayload.evento="erro_interno"` |
| Redis fora do ar | `jsonPayload.evento="redis_indisponivel"` |
| Ruas ou mapa fora do ar | `jsonPayload.evento=("consulta_de_ruas_falhou" OR "consulta_do_mapa_falhou")` |
| E-mails parados | `jsonPayload.evento=("envio_de_email_falhou" OR "cota_de_emails_esgotada")` |
| Ataque ao login | `jsonPayload.evento="login_recusado"`, com muitas ocorrências em poucos minutos |

## Desfazer uma publicação

```bash
gcloud run revisions list --service rastreio --region southamerica-east1 --project $PROJETO
```
```bash
gcloud run services update-traffic rastreio --to-revisions NOME_DA_REVISAO=100 --region southamerica-east1 --project $PROJETO
```
