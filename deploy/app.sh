#!/usr/bin/env bash
# docker compose del proyecto con PORTFOLIO_DIR definido. Ej: bash deploy/app.sh logs -f api
set -euo pipefail
export PORTFOLIO_DIR="${PORTFOLIO_DIR:-$HOME/portfolio}"
# El front necesita el dominio de las imágenes al construir: sale de R2_PUBLIC_URL de la API.
API_ENV="$PORTFOLIO_DIR/gastronomico/api.env"
if [[ -z "${NEXT_PUBLIC_ASSETS_URL:-}" && -f "$API_ENV" ]]; then
  NEXT_PUBLIC_ASSETS_URL="$(sed -n 's/^R2_PUBLIC_URL=//p' "$API_ENV" | tail -n 1)"
  export NEXT_PUBLIC_ASSETS_URL
fi
# Los accesos demo del login usan la misma contraseña que el seed. Queda pública en el front.
if [[ -z "${NEXT_PUBLIC_DEMO_PASSWORD:-}" && -f "$API_ENV" ]]; then
  NEXT_PUBLIC_DEMO_PASSWORD="$(sed -n 's/^SEED_DEMO_PASSWORD=//p' "$API_ENV" | tail -n 1)"
  export NEXT_PUBLIC_DEMO_PASSWORD
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec docker compose -f deploy/docker-compose.yml "$@"
