# Funções usadas pelos scripts desta pasta.

# Recebe a URL como o Neon copia e devolve a conexão direta, com o certificado conferido.
# O app não funciona com a versão "-pooler", que é a que o Neon oferece primeiro.
conexao_direta() {
  local url="${1//[[:space:]]/}"
  url="${url%%\?*}?sslmode=verify-full"
  url="${url/-pooler./.}"
  if [[ ! "$url" =~ ^postgres(ql)?://[^:/@]+:[^@/]+@[^/@]+/[^/?]+\?sslmode=verify-full$ ]]; then
    echo "Isso não parece a URL do Neon. Ela começa com postgresql:// e inclui usuário e senha." >&2
    return 1
  fi
  printf %s "$url"
}

# A mesma conexão, com o usuário restrito que o app usa. $1: conexão da conta dona. $2: senha em hexadecimal.
conexao_do_app() { printf %s "postgresql://rastreio_app:$2@${1#*@}"; }
