#!/usr/bin/env bash
# Usado pelo render.yaml. O plano gratuito do Render não tem tarefas avulsas, então a
# migração roda no fim da construção: uma vez por versão, e não toda vez que o site acorda.
#   ./deploy/render.sh construir
#   ./deploy/render.sh iniciar
set -euo pipefail
cd "$(dirname "$0")/.."
. deploy/banco.sh

dona="$(conexao_direta "${URL_DO_NEON:?defina URL_DO_NEON com a URL copiada do Neon}")"
# O valor gerado pelo Render tem símbolos que não cabem em uma URL.
senha="$(printf %s "${SENHA_DO_APP:?defina SENHA_DO_APP com um valor aleatório}" | sha256sum | cut -d ' ' -f 1)"
app="$(conexao_do_app "$dona" "$senha")"

case "${1:-}" in
  construir)
    npm ci --include=dev
    npm run build
    DATABASE_URL="$dona" DATABASE_URL_DO_APP="$app" node api/dist/migrar.js
    ;;
  iniciar)
    # O processo que atende o público não recebe a senha da conta dona.
    unset URL_DO_NEON SENHA_DO_APP
    export DATABASE_URL="$app" APP_URL="${APP_URL:-${RENDER_EXTERNAL_URL:-}}"
    exec node api/dist/server.js
    ;;
  *)
    echo "Use: $0 construir | iniciar" >&2
    exit 1
    ;;
esac
