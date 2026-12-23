#!/usr/bin/env bash
# Publica no Google Cloud Run. Preparação e explicações em PUBLICACAO.md.
#   PROJETO=meu-projeto ./deploy/publicar.sh
set -euo pipefail
cd "$(dirname "$0")/.."

: "${PROJETO:?defina PROJETO com o ID do projeto no Google Cloud}"
REGIAO="${REGIAO:-southamerica-east1}"
# O endereço do Cloud Run é conhecido antes da primeira publicação.
if [ -z "${APP_URL:-}" ]; then
  APP_URL="https://rastreio-$(gcloud projects describe "$PROJETO" --format 'value(projectNumber)').$REGIAO.run.app"
fi
# Sem o segredo do e-mail, o site vai ao ar só com visitantes. É uma busca, e não um
# "describe", para uma falha do gcloud parar aqui em vez de desligar as contas.
com_email="$(gcloud secrets list --project "$PROJETO" --filter 'name ~ /smtp-url$' --format 'value(name)')"
if [ -z "$com_email" ]; then echo "Sem e-mail configurado: publicando só com a entrada como visitante."; fi
# Por padrão, o remetente é a própria conta que envia os e-mails.
if [ -n "$com_email" ] && [ -z "${EMAIL_REMETENTE:-}" ]; then
  conta="$(gcloud secrets versions access latest --secret smtp-url --project "$PROJETO" | sed -E 's#^smtps://([^:]+):.*#\1#; s/%40/@/')"
  EMAIL_REMETENTE="Rota do Carteiro <$conta>"
fi
# Teto de cópias: limita a conta e as conexões com o banco (3 cópias x 10 = 30).
# Com o servidor público de trajetos, uma só: ele aceita 1 consulta por segundo no total.
if [ -n "${OSRM_URL:-}" ]; then MAX_COPIAS="${MAX_COPIAS:-3}"; else MAX_COPIAS="${MAX_COPIAS:-1}"; fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Há mudanças sem commit. Publique só o que está no Git." >&2
  exit 1
fi

IMAGEM="$REGIAO-docker.pkg.dev/$PROJETO/rastreio/app:$(git rev-parse --short=12 HEAD)"
comum=(--project "$PROJETO" --region "$REGIAO" --quiet)

gcloud builds submit --project "$PROJETO" --region "$REGIAO" --tag "$IMAGEM" .

# A migração roda antes, com a conta dona das tabelas, que o app não conhece.
gcloud run jobs deploy rastreio-migrar "${comum[@]}" --image "$IMAGEM" \
  --service-account "rastreio-migrar@$PROJETO.iam.gserviceaccount.com" \
  --command node --args api/dist/migrar.js --max-retries 0 --memory 1Gi \
  --set-secrets "DATABASE_URL=database-url-dona:latest,DATABASE_URL_DO_APP=database-url-app:latest"
gcloud run jobs execute rastreio-migrar "${comum[@]}" --wait

segredos="DATABASE_URL=database-url-app:latest,CHAVE_SEGREDOS=chave-segredos:latest"
# Opcional: os limites por IP passam a valer para todas as cópias juntas.
if [ "${COM_REDIS:-nao}" = sim ]; then segredos+=",REDIS_URL=redis-url:latest"; fi

variaveis="TRUST_PROXY=1|DB_POOL_MAX=10|APP_URL=$APP_URL"
if [ -n "$com_email" ]; then
  segredos+=",SMTP_URL=smtp-url:latest"
  variaveis+="|EMAIL_REMETENTE=$EMAIL_REMETENTE"
else
  variaveis+="|CONTAS=nao"
fi
if [ -n "${OSRM_URL:-}" ]; then variaveis+="|OSRM_URL=$OSRM_URL"; fi
if [ -n "${MAPA_URL:-}" ]; then variaveis+="|MAPA_URL=$MAPA_URL"; fi

# O ^|^ troca o separador, para o remetente poder ter vírgula.
gcloud run deploy rastreio "${comum[@]}" --image "$IMAGEM" \
  --service-account "rastreio-app@$PROJETO.iam.gserviceaccount.com" \
  --allow-unauthenticated --max-instances "$MAX_COPIAS" --min-instances 0 \
  --concurrency 80 --cpu 1 --memory 512Mi --timeout 30 \
  --set-env-vars "^|^$variaveis" \
  --set-secrets "$segredos"

echo
echo "Publicado em $APP_URL"
