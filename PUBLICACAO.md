# Publicação

O site e a API vão juntos em uma imagem Docker, no **Google Cloud Run**, com o banco no **Neon**. O script `deploy/publicar.sh` constrói a imagem, roda a migração e publica.

> O script ainda não foi executado em uma conta real do Google Cloud. A imagem, a migração e o usuário restrito são testados no CI.

## Preparação (uma vez)

### 1. Banco

Crie um projeto no Neon, copie a URL da conta dona e troque o final para `?sslmode=verify-full`. O app se recusa a subir em produção sem isso.

### 2. E-mail

Qualquer provedor SMTP com TLS direto (porta 465) serve. Sem domínio próprio, o mais simples é uma conta Gmail criada só para o projeto: ative a verificação em duas etapas, crie uma **senha de app** e use:

```text
smtps://sua-conta%40gmail.com:senhadeapp@smtp.gmail.com:465
```

O `@` do usuário vira `%40`, e a senha vai sem espaços. O remetente precisa ser a mesma conta. O app envia no máximo 300 e-mails por dia (`EMAILS_POR_DIA`); ajuste ao limite do seu provedor.

### 3. Google Cloud

Troque `meu-projeto` pelo ID do seu projeto:

```bash
export PROJETO=meu-projeto REGIAO=southamerica-east1
```
```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --project $PROJETO
```
```bash
gcloud artifacts repositories create rastreio --repository-format docker --location $REGIAO --project $PROJETO
```

Uma conta de serviço para o app e outra para a migração, sem nenhuma permissão no projeto:

```bash
for conta in rastreio-app rastreio-migrar; do gcloud iam service-accounts create $conta --project $PROJETO; done
```

### 4. Segredos

Cada comando espera você colar o valor e apertar Ctrl+D duas vezes, sem Enter no final. Assim ele não fica no histórico do terminal:

```bash
gcloud secrets create database-url-dona --data-file=- --project $PROJETO
```
```bash
gcloud secrets create database-url-app --data-file=- --project $PROJETO
```
```bash
gcloud secrets create smtp-url --data-file=- --project $PROJETO
```
```bash
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create chave-segredos --data-file=- --project $PROJETO
```

O Redis é opcional: ele só faz diferença com mais de uma cópia do app, porque sem ele cada uma conta os limites por IP sozinha. Para usar, crie um banco gratuito no Upstash, na mesma região, e guarde a URL `rediss://`:

```bash
gcloud secrets create redis-url --data-file=- --project $PROJETO
```
```bash
gcloud secrets add-iam-policy-binding redis-url --member serviceAccount:rastreio-app@$PROJETO.iam.gserviceaccount.com --role roles/secretmanager.secretAccessor --project $PROJETO
```

Na hora de publicar, acrescente `COM_REDIS=sim` antes do comando.

O valor de `database-url-app` é a mesma URL do Neon, com o usuário `rastreio_app` e uma senha nova, criados no passo 5. Se `chave-segredos` for perdida ou trocada, quem ativou a verificação em duas etapas só entra com um código de reserva.

Cada conta lê só os segredos que usa:

```bash
for s in database-url-app smtp-url chave-segredos; do gcloud secrets add-iam-policy-binding $s --member serviceAccount:rastreio-app@$PROJETO.iam.gserviceaccount.com --role roles/secretmanager.secretAccessor --project $PROJETO; done
```
```bash
gcloud secrets add-iam-policy-binding database-url-dona --member serviceAccount:rastreio-migrar@$PROJETO.iam.gserviceaccount.com --role roles/secretmanager.secretAccessor --project $PROJETO
```

### 5. Primeira migração e usuário restrito

A migração também carrega as 165 mil cidades (uns 90 MB no banco). Na sua máquina, com a URL da conta dona:

```bash
npm ci && npm run build
```
```bash
DATABASE_URL="<url da conta dona>" npm run migrar -w api
```
```bash
psql "<url da conta dona>" -v senha="<senha nova>" -f deploy/usuario-do-app.sql
```

### 6. Limite de gastos

Em **Faturamento → Orçamentos e alertas**, crie um orçamento baixo com aviso por e-mail. O alerta **não** interrompe a cobrança: quem limita o gasto é o teto de cópias do script (`MAX_COPIAS`).

### 7. Serviços de mapa

Não precisam de conta nem de chave, mas são gratuitos e sem garantia: se um deles sair do ar, o site continua funcionando sem as ruas.

- **Trajetos:** o servidor de demonstração do OSRM aceita 1 consulta por segundo e só uso não comercial. Cada cópia do app controla esse ritmo sozinha, então o script publica **uma cópia só**. Para ter mais cópias ou uso comercial, [suba um OSRM próprio](https://github.com/Project-OSRM/osrm-backend) e publique com `OSRM_URL=https://endereco`; o teto passa a ser de 3 cópias.
- **Mapa de ruas:** o OpenFreeMap não limita os acessos. Para usar outro servidor com o mesmo formato (OpenMapTiles), publique com `MAPA_URL=https://endereco`.

## Publicar

O endereço do Cloud Run já é conhecido antes da primeira publicação: `https://rastreio-NUMERO.southamerica-east1.run.app`, em que `NUMERO` sai de:

```bash
gcloud projects describe $PROJETO --format 'value(projectNumber)'
```
```bash
APP_URL=https://rastreio-NUMERO.southamerica-east1.run.app EMAIL_REMETENTE='Rota do Carteiro <sua-conta@gmail.com>' ./deploy/publicar.sh
```

## Depois de publicar

1. Abra o site, crie uma conta e confira se o e-mail chega.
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
gcloud run revisions list --service rastreio --region $REGIAO --project $PROJETO
```
```bash
gcloud run services update-traffic rastreio --to-revisions NOME_DA_REVISAO=100 --region $REGIAO --project $PROJETO
```
