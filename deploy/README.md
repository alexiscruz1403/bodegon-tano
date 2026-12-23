# Despliegue en la VPS

Todo corre en Docker en una VPS compartida por los proyectos del portfolio (Ubuntu 24.04, usuario `deploy`
en el grupo `docker`, sin necesidad de `sudo`):

```
                    ┌──────────── red Docker "portfolio" ─────────────┐
internet ─ 80/443 ─ │ portfolio-caddy ─┬─ gastronomico-web:3000        │
                    │                  └─ gastronomico-api:4000 ─┐     │
                    │ portfolio-postgres:5432 ◄─────────────────┤     │
                    └───────────────────────────────────────────│─────┘
                      red interna "cache": gastronomico-redis ◄─┘
```

| Pieza            | Archivo                                    | Qué es                                                                        |
| ---------------- | ------------------------------------------ | ----------------------------------------------------------------------------- |
| Infra compartida | `deploy/infra/docker-compose.yml`          | Caddy (HTTPS automático) y PostgreSQL 17.6, proyecto Compose `portfolio`      |
| Sitios           | `deploy/caddy/gastronomico.caddy`          | Bloque de Caddy del proyecto; el deploy lo copia a `~/portfolio/infra/sites/` |
| Proyecto         | `deploy/docker-compose.yml` + `Dockerfile` | Imágenes `api`, `web` y `migrate`, y Redis para la caché                      |

## Archivos en la VPS (fuera de git, `chmod 600`)

| Archivo                            | Contenido                                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `~/portfolio/secrets.env`          | `ACME_EMAIL`, `CLOUDFLARE_API_TOKEN` (opcional) y credenciales de R2 (`BACKUP_BUCKET`, `AWS_*`) |
| `~/portfolio/infra/.env`           | `PORTFOLIO_DIR`, `POSTGRES_PASSWORD` (generada) y los dos anteriores                            |
| `~/portfolio/gastronomico/api.env` | Entorno de la API: `DATABASE_URL`, `JWT_ACCESS_SECRET` (generados), `SEED_DEMO_PASSWORD`, etc.  |

## Primer despliegue

```bash
git clone https://github.com/alexiscruz1403/sistema-gestion-gastronomico.git ~/apps/gastronomico
cd ~/apps/gastronomico
bash deploy/setup-vps.sh        # crea los .env y genera contraseñas/secretos sin mostrarlos
bash deploy/deploy.sh           # infra + base del proyecto + build + migraciones + arranque
bash deploy/app.sh run --rm migrate pnpm exec prisma db seed   # demo, una vez
```

El DNS de `bodegontano.alexis-cruz.website` apunta directo a la VPS (sin proxy de Cloudflare), así que Caddy
obtiene el certificado por HTTP-01. `CORS_ORIGIN` y `PUBLIC_WEB_URL` se definen en
`deploy/docker-compose.yml` y pisan lo que diga `api.env`.

Comprobar: `curl https://bodegontano.alexis-cruz.website/api/v1/health`.

## Imágenes de la carta (R2)

Para subir fotos de productos, sumar a `~/portfolio/gastronomico/api.env`:

```bash
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...        # token con permiso de escritura solo sobre el bucket
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=...
R2_PUBLIC_URL=https://assets.ejemplo.com   # dominio público del bucket
R2_PREFIX=gastronomico/
```

`deploy/app.sh` toma `R2_PUBLIC_URL` como `NEXT_PUBLIC_ASSETS_URL` al construir la web. El bucket necesita una
regla de CORS que permita `PUT` (con `Content-Type`) desde `PUBLIC_WEB_URL`. Sin estas variables la carta funciona
igual y el editor muestra que la subida no está configurada.

## Deploys siguientes (GitHub Actions)

El job `deploy` de `.github/workflows/ci.yml` corre en cada push a `main` con CI verde: actualiza el checkout
y ejecuta `deploy/deploy.sh`. En el repo de GitHub, environment `production`:

- **Secret** `VPS_SSH_KEY`: clave privada dedicada a Actions (su pública en `~/.ssh/authorized_keys` de `deploy`).
- **Variables**: `VPS_HOST`, `VPS_USER=deploy`, `VPS_SSH_FINGERPRINT` (huella ECDSA del host),
  `PUBLIC_URL=https://bodegontano.alexis-cruz.website` y `DEPLOY_ENABLED=true`.

## Caché (Redis)

El servicio `redis` es solo de este proyecto: red interna sin salida a internet, sin puertos publicados, 64 MB y sin
persistencia. `REDIS_URL` ya está en `deploy/docker-compose.yml`, no hay que tocar `api.env`. Si se cae, la API sigue
leyendo de PostgreSQL. Para vaciarla a mano (por ejemplo, después de tocar la base por SQL):

```bash
bash deploy/app.sh exec redis redis-cli FLUSHALL
```

## Datos demo

`DEMO_MODE` está activo en `deploy/docker-compose.yml`: la API simula la actividad del local y **cada medianoche de
Argentina borra todo y vuelve a cargar el seed**, incluidas las imágenes de R2 bajo `R2_PREFIX` que no son del seed
(`products/` y `restaurants/`; los backups no se tocan). Si la API estaba apagada a esa hora, lo hace al arrancar.
Necesita `SEED_DEMO_PASSWORD` en `api.env`: sin ella la API no arranca.

El deploy corre las migraciones pero **no** el seed. Si el seed cambia, se ve después de la medianoche; para verlo
antes, hay que correrlo a mano.

**El seed borra y vuelve a crear el restaurante demo**: se pierden los pedidos y los cambios hechos a mano. Los IDs y los
QR se mantienen. Primero, el backup:

```bash
bash deploy/backup.sh
bash deploy/app.sh run --rm migrate pnpm exec prisma db seed
bash deploy/app.sh exec redis redis-cli FLUSHALL   # si no, la carta vieja dura hasta 5 minutos
```

El login muestra los botones "Entrar como" si `SEED_DEMO_PASSWORD` está en `api.env`: `deploy/app.sh` la pasa al
construir la web. Cualquier visitante puede entrar como administrador y cambiar los datos; se recuperan con el reinicio.

## Backups

`deploy/backup.sh`: `pg_dump` diario de `gastronomico_db` a R2 en `backups/gastronomico/`, retención de 7 días.
Cron del usuario `deploy` (`crontab -e`):

```
45 2 * * * bash $HOME/apps/gastronomico/deploy/backup.sh >> $HOME/logs/backup-gastronomico.log 2>&1
```

Con el servidor en UTC son las 23:45 de Argentina: justo antes del reinicio de la demo, que es a las 03:00 UTC. Más
tarde guardaría una base recién cargada.

Restaurar: descargar el `.dump` y `docker exec -i portfolio-postgres pg_restore -U postgres -d gastronomico_db --clean < archivo.dump`.

## Operación

`deploy/app.sh` es `docker compose` del proyecto con `PORTFOLIO_DIR` ya definido.

```bash
bash deploy/app.sh logs -f api      # logs
bash deploy/app.sh ps               # estado
docker exec portfolio-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```
