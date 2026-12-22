#!/usr/bin/env bash
# Preparación inicial (idempotente) de la VPS para gastronómico. Corre como el usuario deploy,
# sin sudo: solo necesita Docker. Genera las contraseñas y secretos sin mostrarlos.
# Requiere ~/portfolio/secrets.env con ACME_EMAIL (CLOUDFLARE_API_TOKEN opcional).
set -euo pipefail
umask 077

PORTFOLIO_DIR="${PORTFOLIO_DIR:-$HOME/portfolio}"
SECRETS="$PORTFOLIO_DIR/secrets.env"
INFRA_ENV="$PORTFOLIO_DIR/infra/.env"
API_ENV="$PORTFOLIO_DIR/gastronomico/api.env"
PUBLIC_URL="${PUBLIC_URL:-https://bodegontano.alexis-cruz.website}"

mkdir -p "$PORTFOLIO_DIR/infra/sites" "$PORTFOLIO_DIR/gastronomico" "$HOME/logs"
chmod 755 "$PORTFOLIO_DIR/infra/sites"

if [[ ! -f "$INFRA_ENV" ]]; then
  test -f "$SECRETS" || { echo "Falta $SECRETS"; exit 1; }
  {
    echo "PORTFOLIO_DIR=$PORTFOLIO_DIR"
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
    grep -E '^(CLOUDFLARE_API_TOKEN|ACME_EMAIL)=' "$SECRETS"
  } > "$INFRA_ENV"
  echo "✓ Creado $INFRA_ENV"
fi

if [[ ! -f "$API_ENV" ]]; then
  {
    echo "NODE_ENV=production"
    echo "PORT=4000"
    echo "JWT_ACCESS_SECRET=$(openssl rand -base64 48 | tr -d '\n')"
    echo "JWT_ACCESS_TTL_SECONDS=900"
    echo "REFRESH_TOKEN_TTL_DAYS=7"
    echo "CORS_ORIGIN=$PUBLIC_URL"
    echo "PUBLIC_WEB_URL=$PUBLIC_URL"
    echo "SWAGGER_ENABLED=true"
    echo "SEED_DEMO_PASSWORD=demo-almacen-2026"
  } > "$API_ENV"
  echo "✓ Creado $API_ENV (DATABASE_URL se agrega en el primer deploy)"
fi

echo "Listo. Siguiente paso: bash deploy/deploy.sh"
