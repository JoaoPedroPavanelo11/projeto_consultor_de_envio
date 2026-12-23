#!/usr/bin/env bash
# Prepara o Google Cloud para a publicação. Rode uma vez; se parar no meio, rode de novo:
# ele pula o que já está pronto. As senhas são pedidas na tela e vão direto para o Secret Manager.
#   PROJETO=meu-projeto ./deploy/preparar.sh
set -euo pipefail

: "${PROJETO:?defina PROJETO com o ID do projeto no Google Cloud}"
REGIAO="${REGIAO:-southamerica-east1}"

gc() { gcloud "$@" --project "$PROJETO" --quiet; }
parar() { echo "$1" >&2; exit 1; }
tem() { gc secrets describe "$1" >/dev/null 2>&1; }
guardar() { gc secrets create "$1" --replication-policy automatic --data-file=- >/dev/null; echo "  guardado: $1"; }

echo "1/5 Ativando os serviços (pode levar alguns minutos)"
gc services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
numero="$(gcloud projects describe "$PROJETO" --format 'value(projectNumber)')"

echo "2/5 Lugar das imagens e contas de serviço"
gc artifacts repositories describe rastreio --location "$REGIAO" >/dev/null 2>&1 ||
  gc artifacts repositories create rastreio --repository-format docker --location "$REGIAO"
for conta in rastreio-app rastreio-migrar; do
  gc iam service-accounts describe "$conta@$PROJETO.iam.gserviceaccount.com" >/dev/null 2>&1 || gc iam service-accounts create "$conta"
done
# A conta que constrói a imagem. Em alguns projetos ela já nasce com permissão, em outros não.
gc projects add-iam-policy-binding "$PROJETO" --condition None --role roles/run.builder \
  --member "serviceAccount:$numero-compute@developer.gserviceaccount.com" >/dev/null

echo "3/5 Banco de dados"
if ! tem database-url-dona; then
  read -rsp "  Cole a URL do Neon e aperte Enter (ela não aparece na tela): " url; echo
  # A conexão direta e com o certificado conferido, qualquer que seja a versão copiada.
  url="${url%%\?*}?sslmode=verify-full"
  url="${url/-pooler./.}"
  [[ "$url" =~ ^postgres(ql)?://[^:/@]+:[^@/]+@[^/@]+/[^/?]+\?sslmode=verify-full$ ]] || parar "Isso não parece a URL do Neon. Ela começa com postgresql:// e inclui usuário e senha."
  printf %s "$url" | guardar database-url-dona
fi
if ! tem database-url-app; then
  dona="$(gc secrets versions access latest --secret database-url-dona)"
  printf %s "postgresql://rastreio_app:$(openssl rand -hex 24)@${dona#*@}" | guardar database-url-app
fi

echo "4/5 E-mail e chave do app"
if ! tem smtp-url; then
  echo "  O e-mail é opcional. Sem ele, o site aceita só visitantes, sem cadastro."
  read -rp "  Gmail que vai enviar as mensagens (ou só Enter para seguir sem e-mail): " email
  if [ -n "$email" ]; then
    [[ "$email" =~ ^[^@[:space:]:/]+@[^@[:space:]:/]+$ ]] || parar "Esse e-mail não parece válido."
    read -rsp "  Senha de app desse Gmail (não aparece na tela): " senha; echo
    senha="${senha//[[:space:]]/}"
    [[ "$senha" =~ ^[a-zA-Z]{16}$ ]] || parar "A senha de app tem 16 letras. A senha normal da conta não funciona aqui."
    printf %s "smtps://${email/@/%40}:$senha@smtp.gmail.com:465" | guardar smtp-url
  fi
fi
tem chave-segredos || openssl rand -base64 32 | tr -d '\n' | guardar chave-segredos

echo "5/5 Permissões: cada conta lê só os segredos que usa"
permitir() {
  gc secrets add-iam-policy-binding "$2" --condition None --role roles/secretmanager.secretAccessor \
    --member "serviceAccount:$1@$PROJETO.iam.gserviceaccount.com" >/dev/null
}
for segredo in database-url-app chave-segredos; do permitir rastreio-app "$segredo"; done
if tem smtp-url; then permitir rastreio-app smtp-url; fi
for segredo in database-url-dona database-url-app; do permitir rastreio-migrar "$segredo"; done

echo
echo "Tudo pronto. Nada foi publicado ainda. Para publicar:"
echo "  PROJETO=$PROJETO ./deploy/publicar.sh"
