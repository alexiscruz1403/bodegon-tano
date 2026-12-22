#!/usr/bin/env bash
# Deploy en la VPS (lo ejecuta GitHub Actions por SSH después de actualizar el checkout).
# Levanta la infraestructura compartida si hace falta, construye las imágenes, migra y reinicia.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PORTFOLIO_DIR="${PORTFOLIO_DIR:-$HOME/portfolio}"
INFRA_ENV="$PORTFOLIO_DIR/infra/.env"
cd "$REPO_DIR"

infra() { docker compose -f deploy/infra/docker-compose.yml --env-file "$INFRA_ENV" "$@"; }
app() { bash deploy/app.sh "$@"; }

echo "→ Infraestructura compartida (Caddy + Postgres)"
infra up -d --build --wait

echo "→ Base de datos del proyecto"
bash deploy/infra/bootstrap-project-db.sh gastronomico_db gastronomico_app \
  "$PORTFOLIO_DIR/gastronomico/api.env" DATABASE_URL

echo "→ Build de imágenes"
app --profile tools build

echo "→ Migraciones"
app run --rm migrate

echo "→ API y web"
app up -d --wait --remove-orphans redis api web

echo "→ Caddy"
install -m 644 deploy/caddy/gastronomico.caddy "$PORTFOLIO_DIR/infra/sites/gastronomico.caddy"
docker exec portfolio-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile

docker image prune -f >/dev/null
echo "✓ Deploy terminado: $(git rev-parse --short HEAD)"
