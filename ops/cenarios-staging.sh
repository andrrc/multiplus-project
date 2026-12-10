#!/usr/bin/env bash
# Dados fictícios de teste no staging (scripts/cenarios-staging.ts). Uso: bash ops/cenarios-staging.sh popular|desativar
# Roda pelo CI depois do deploy, quando o commit traz [cenarios-staging] ou [cenarios-staging:desativar].
# Só para o staging: o script recusa rodar sem CENARIOS_CONFIRMAR=staging, que só este arquivo define.
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

acao="${1:-}"
[[ "$acao" == "popular" || "$acao" == "desativar" ]] || { echo "ERRO: use popular ou desativar" >&2; exit 1; }
[[ -f .env ]] || { echo "ERRO: .env não encontrado" >&2; exit 1; }

set -a
# shellcheck disable=SC1091
. ./.env
set +a

compose_files=(-f docker-compose.yml)
if [[ "${PROXY_MODE:-standalone}" == "external" ]]; then
  compose_files+=(-f docker-compose.proxy.yml)
fi

# --build: a imagem do seed pode ser de um deploy anterior, sem o script de cenários.
docker compose "${compose_files[@]}" --profile ops run --build --rm \
  -e CENARIOS_CONFIRMAR=staging \
  seed npx tsx scripts/cenarios-staging.ts "$acao"
