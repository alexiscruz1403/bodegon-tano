# Bodegón Tano

Restaurant management platform: a public menu with QR ordering, a cashier desk, a live floor plan, a real-time kitchen display and a pickup screen, for one or more branches. The interface is in Spanish, for restaurants in Argentina.

**Demo:** [bodegontano.alexis-cruz.website](https://bodegontano.alexis-cruz.website) (in **Panel del personal**, the "Entrar como..." buttons open each role with one click)

![Demo of an online order: the customer orders, the cashier confirms, the kitchen prepares it, the pickup screen calls the number and the counter hands it over](.github/media/demo.gif)

One online order across four screens: the customer orders from the menu, the cashier confirms, the kitchen prepares it, the pickup screen and the customer's phone find out instantly, and the counter hands it over with a number and a code. Nothing is reloaded: every change arrives over a socket.

## Stack

| Layer     | Technology                                                                                  |
| --------- | ------------------------------------------------------------------------------------------- |
| Web       | Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query, Zustand, React Hook Form |
| API       | NestJS 11, Prisma 7 (PostgreSQL 17), Redis 7 (ioredis), nestjs-zod, Swagger, pino           |
| Real time | Socket.IO                                                                                   |
| Offline   | Custom service worker, IndexedDB (`idb-keyval`), TanStack Query persistence                 |
| Storage   | Cloudflare R2 (S3-compatible API, presigned URLs)                                           |
| Tests     | Vitest, Supertest, Testing Library, Playwright                                              |
| Tooling   | Strict TypeScript, pnpm workspaces, Turborepo, ESLint, Prettier                             |
| Infra     | Docker, Caddy, GitHub Actions, shared VPS                                                   |

## Features

- **Public menu** per branch and per table QR, with variants, extras, notes and live availability. Outside opening hours it shows that the branch is closed and when it opens, and takes no orders.
- **Orders** for a table, for pickup or online, with one state machine shared by the API and the web: pending, confirmed, preparing, ready, delivered, cancelled.
- **Order tracking and pickup screen:** customers follow their order from the phone, and the TV at the counter calls the numbers without showing personal data.
- **Cashier:** confirm, edit, cancel and charge orders; hand them over with the order number and a 4-character code.
- **Kitchen display:** tickets in order of arrival with a clock against the estimated time, alerts for new, changed and late orders, sound, keyboard shortcuts and status per item.
- **Floor and tables:** live floor plan for waiters, with their own tables, orders that add up in the table session, transfers between tables, and a closing step that warns about undelivered orders. The cashier can charge and close in one step. A QR order on a free table opens it.
- **Multiple branches:** branch switcher, users assigned to one or more branches (enforced by the API), opening hours that can cross midnight, special closures and product availability per branch.
- **Administration:** daily summary, menu, branches, users and roles, a visual floor plan editor (drag, shape, size, rotation, capacity) and table QR codes as PDF.
- **Order history** with filters by date, status, type, waiter, table and payment, kept in the URL, and a timeline per order.
- **Light and dark mode**, following the system by default.

### Gallery

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/cashier-dark.png">
        <img alt="Cashier: the list of orders with their status, and an online order waiting to be confirmed" src=".github/readme/cashier-light.png">
      </picture>
      <p align="center">Cashier</p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/kitchen-dark.png">
        <img alt="Kitchen display: tickets in order of arrival, each with its clock, items and next action" src=".github/readme/kitchen-light.png">
      </picture>
      <p align="center">Kitchen display</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/floor-dark.png">
        <img alt="Waiter's floor plan with free and occupied tables, and a table with an order ready to be served" src=".github/readme/floor-light.png">
      </picture>
      <p align="center">Floor plan</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/pickup-dark.png">
        <img alt="Pickup screen for the TV: numbers in preparation and numbers ready to collect" src=".github/readme/pickup-light.png">
      </picture>
      <p align="center">Pickup screen</p>
    </td>
  </tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/dashboard-dark.png">
        <img alt="Daily summary: orders, revenue, average ticket, preparation time, best sellers and orders per hour" src=".github/readme/dashboard-light.png">
      </picture>
      <p align="center">Daily summary</p>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/floor-editor-dark.png">
        <img alt="Floor plan editor with a table selected and its number, capacity, shape, size and rotation" src=".github/readme/floor-editor-light.png">
      </picture>
      <p align="center">Floor plan editor</p>
    </td>
  </tr>
  <tr>
    <td align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/menu-dark.png">
        <img width="300" alt="Public menu on a phone, with categories, photos and prices" src=".github/readme/menu-light.png">
      </picture>
      <p align="center">Public menu</p>
    </td>
    <td align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/readme/tracking-dark.png">
        <img width="300" alt="Order tracking on a phone, with the number, the pickup code and the progress" src=".github/readme/tracking-light.png">
      </picture>
      <p align="center">Order tracking</p>
    </td>
  </tr>
</table>

The screenshots follow your GitHub theme. They are regenerated, like the GIF, with [`readme-screenshots.mjs`](apps/web/scripts/readme-screenshots.mjs).

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    C[Customer's phone<br/>menu and tracking]
    S[Staff<br/>cashier, floor, kitchen, admin]
    TV[Pickup TV]
  end

  subgraph VPS["VPS (Docker)"]
    CADDY[Caddy<br/>TLS and proxy]
    WEB[Next.js<br/>SSR + React Query]
    subgraph API["NestJS /api/v1"]
      REST[REST controllers<br/>Zod + role guards]
      DOM[Domain services<br/>order transitions]
      EV((EventEmitter2<br/>orders.changed))
      GW[Socket.IO gateway<br/>/realtime]
    end
    PG[(PostgreSQL<br/>Prisma)]
    RD[(Redis<br/>menu cache)]
  end

  R2[(Cloudflare R2<br/>images, backups)]

  C & S & TV --> CADDY
  CADDY -- "/" --> WEB
  CADDY -- "/api/*" --> REST
  CADDY -- "/socket.io" --> GW
  WEB -- SSR --> REST
  REST --> DOM --> PG
  DOM -. menu reads .-> RD
  DOM -- "after commit" --> EV --> GW
  GW -. rooms .-> C & S & TV
  REST -- "presigned URLs" --> R2
  S -. direct upload .-> R2
```

- **The domain knows nothing about Socket.IO:** each order change is published as an event **after** its transaction commits, and the gateway hands it out by room.
- **One source of truth:** `packages/shared` holds the Zod schemas, the order state machine and the event and room names. The API and the web validate and type with the same code.
- **Sessions:** a 15-minute JWT access token kept only in browser memory, and an opaque refresh token in an `httpOnly` cookie, stored as a hash and **rotated** on every use. Reusing a rotated token (outside a 30-second window) revokes every session.
- **Private by default:** global guards require a session and check roles; `@Public()` opens an endpoint. The Socket.IO gateway validates the same JWT.
- **Hardening:** rate limiting (stricter on login, refresh and public orders), Helmet, restricted CORS and a single error format, `{ statusCode, error, message, details? }`.

## Data model

The main entities. There are also tables for refresh tokens, special closures, daily order counters, and the links between users and branches and between products and modifier groups.

```mermaid
erDiagram
  RESTAURANT ||--o{ BRANCH : ""
  RESTAURANT ||--o{ USER : ""
  RESTAURANT ||--o{ CATEGORY : ""
  RESTAURANT ||--o{ MODIFIER_GROUP : ""
  USER }o--o{ BRANCH : "works at"
  BRANCH ||--o{ OPENING_HOUR : ""
  BRANCH ||--o{ DINING_AREA : ""
  DINING_AREA ||--o{ TABLE : ""
  USER |o--o{ TABLE : "waits on"
  TABLE ||--o{ TABLE_SESSION : "one open at a time"
  CATEGORY ||--o{ PRODUCT : ""
  PRODUCT ||--o{ PRODUCT_VARIANT : ""
  PRODUCT }o--o{ MODIFIER_GROUP : offers
  MODIFIER_GROUP ||--o{ MODIFIER_OPTION : ""
  BRANCH ||--o{ BRANCH_PRODUCT_AVAILABILITY : ""
  PRODUCT ||--o{ BRANCH_PRODUCT_AVAILABILITY : ""
  BRANCH ||--o{ ORDER : ""
  TABLE |o--o{ ORDER : ""
  TABLE_SESSION |o--o{ ORDER : "adds up"
  USER |o--o{ ORDER : "serves or creates"
  ORDER ||--o{ ORDER_ITEM : ""
  ORDER ||--o{ ORDER_STATUS_HISTORY : timeline
  PRODUCT ||--o{ ORDER_ITEM : ""
  PRODUCT_VARIANT |o--o{ ORDER_ITEM : ""
  ORDER_ITEM ||--o{ ORDER_ITEM_MODIFIER : ""
  MODIFIER_OPTION ||--o{ ORDER_ITEM_MODIFIER : ""

  ORDER {
    int order_number "restarts every day"
    date business_date
    char pickup_code "4 characters"
    uuid tracking_token
    order_type type "DINE_IN or TAKEAWAY"
    order_source source "QR, ONLINE or STAFF"
    order_status status
    payment_status payment_status
    decimal total
  }
  ORDER_ITEM {
    varchar product_name "copied when ordering"
    decimal unit_price "copied when ordering"
    smallint quantity
    item_status status
  }
  TABLE {
    varchar label
    smallint capacity
    table_shape shape
    int pos_x
    int pos_y
    table_status status
    varchar qr_token
  }
  TABLE_SESSION {
    smallint guests
    timestamptz opened_at
    timestamptz closed_at
  }
  PRODUCT {
    varchar name
    decimal base_price
    smallint prep_time_minutes
    boolean is_available
  }
  BRANCH_PRODUCT_AVAILABILITY {
    boolean is_available "overrides the product"
  }
```

PostgreSQL enforces the rules that matter, not only the API:

- A partial unique index allows a single open session per table.
- An order number is unique per branch and business day.
- `CHECK` constraints reject negative prices and totals, empty quantities, and pickup orders tied to a table.
- Items keep the name and price from when they were ordered, so later menu changes never alter past orders.

## Structure

```
apps/
  api/          NestJS: REST API, Socket.IO gateway, Prisma, auth and live demo
    prisma/     schema, migrations, seed and menu photos
    test/       API e2e tests
  web/          Next.js: public menu, tracking, pickup screen and staff panel
    e2e/        Playwright: orders, floor, offline, installation and mobile
    scripts/    generates the images in this README
packages/
  shared/       enums, Zod schemas, order state machine, real-time events and rooms
  config/       shared tsconfig and ESLint
deploy/         Docker Compose for the VPS, Caddy, deploy and backup scripts
Dockerfile      production images: api, migrate and web
```

## Installable apps (PWA)

Each staff role and each branch menu is its own app, with its name, icon and home screen:

| App                          | For       | Opens at                   | Manifest                                   |
| ---------------------------- | --------- | -------------------------- | ------------------------------------------ |
| Administración               | Admins    | `/admin`                   | `/apps/admin/app.webmanifest`              |
| Caja                         | Cashiers  | `/caja`                    | `/apps/caja/app.webmanifest`               |
| Salón                        | Waiters   | `/salon`                   | `/apps/salon/app.webmanifest`              |
| Cocina                       | Cooks     | `/cocina`                  | `/apps/cocina/app.webmanifest`             |
| Bodegón Tano, one per branch | Customers | `/r/[restaurant]/[branch]` | `/r/[restaurant]/[branch]/app.webmanifest` |

- A banner offers to install the app of the current role or branch. **Instalar** opens the browser dialog; closing the banner hides it for 30 days on that device.
- The staff menu also keeps an **Instalar app** button.
- On iPhone and iPad, where a website cannot open the installation, the banner explains the steps: Compartir, then "Agregar a inicio".
- The kitchen app opens in full screen and landscape, for a fixed tablet.
- Installing requires HTTPS (or `localhost`) and grants no permissions: the API still controls access.

## Offline

| Without a connection                                       | What happens                                   |
| ---------------------------------------------------------- | ---------------------------------------------- |
| View, reload or reopen screens already used                | Works with the last saved data                 |
| Change kitchen statuses, confirm, hand over and charge     | Queued and sent when the connection returns    |
| New order (staff or customer)                              | Blocked; the ticket, cart and details are kept |
| Tables, cancelling, editing items, handover by code, admin | Needs a connection                             |

- Connectivity comes from `/api/v1/health`, not just the browser: a network that cannot reach the server also counts as offline.
- The service worker (`public/sw.js`, production build only) stores the screens. Operational data stays in IndexedDB for 24 hours or until the person signs out. Tokens are never stored.
- The queue (`lib/outbox`) sends in order, from a single tab and with the real time of each change. If the server rejects one, the app checks the order: if it is already in that state, the change counts as done; otherwise the server wins and the change is left for review.
- Changes older than 30 minutes and payments whose total changed are not sent on their own: they ask for "Enviar igual" (send anyway) or "Descartar" (discard).

## Realtime

Socket.IO on the `/realtime` namespace (path `/socket.io`, same origin as the web).

| Room                  | Who joins                                   | Receives                                         |
| --------------------- | ------------------------------------------- | ------------------------------------------------ |
| `branch:{id}:kitchen` | Kitchen and admin, on connecting with a JWT | `order.created`, `order.updated`, status changes |
| `branch:{id}:staff`   | Cashier, waiters and admin, with a JWT      | Order and table events of the branch             |
| `branch:{id}:pickup`  | Pickup screen, with a public `join`         | `pickup.board_updated` (numbers only)            |
| `order:{token}`       | Tracking page, with a `join` and its token  | `order.status_changed`                           |

- Staff authenticate in the handshake (`auth.token`). If the token has expired, the client renews it and reconnects on its own.
- The web uses events to invalidate React Query data. If the socket drops, a notice appears and the app falls back to polling; on reconnecting, everything is refreshed.

## Cache

Redis keeps for 5 minutes what is read often and changes little: the menu per branch, opening hours, and the lists of categories, extras and products. Every write to the menu, branches or restaurant invalidates that restaurant's entries before responding, so a new price or availability shows on the next read.

- Orders, kitchen, floor, sessions and users are never cached. "Open now" is computed on every request.
- It is optional: without `REDIS_URL`, or if Redis goes down, the API reads from PostgreSQL. `/api/v1/health` reports it in `cache` (`ok`, `down` or `off`).

## Live demo

With `DEMO_MODE=true`, the API simulates the staff and customers of the three branches (`modules/demo`). It uses the same services as the screens, so every action goes through permissions, stays in the history and arrives over the socket.

| Who       | What they do on their own                                                                   |
| --------- | ------------------------------------------------------------------------------------------- |
| Customers | Order online or by QR during opening hours, with peaks at lunch and dinner                  |
| Cashiers  | Confirm, reject some simulated orders, enter counter orders, charge and hand over           |
| Cooks     | Prepare item by item: most on time, some late, never over 38 minutes                        |
| Waiters   | Open tables, take and serve orders, add desserts or drinks, and close once the bill is paid |

- **When someone signs in, that user's tasks become manual**, and only theirs. The simulation takes over again on sign-out, or about 20 minutes after the screen is closed. Administrators pause nothing.
- Online orders from real people are never rejected automatically.
- Twenty minutes after closing time, everything pending is finished, charged and delivered, except what a person is handling.
- **Daily reset:** at midnight in Argentina all data and uploaded images are deleted and the seed is loaded again. IDs and QR codes do not change.

> `DEMO_MODE=true` deletes the demo restaurant's data and the uploaded images in its R2 folder. Do not turn it on over data you want to keep.

## Local setup

Requirements: Node 22, pnpm 9 (`corepack enable`) and Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:up          # PostgreSQL (gastronomico_dev and gastronomico_test) and Redis in Docker
pnpm db:migrate     # applies the migrations
pnpm db:seed        # three branches, users, menu and orders from the last 7 days
pnpm dev            # web on http://localhost:3000, API on http://localhost:4000
```

If port 5432 is taken, create a `.env` in the root with `POSTGRES_HOST_PORT=5435` and change the port in `DATABASE_URL` and `DATABASE_URL_TEST` in `apps/api/.env`.

- Swagger: http://localhost:4000/api/docs
- Healthcheck: http://localhost:4000/api/v1/health
- Menu photos are only loaded with R2 configured; everything else works without it.
- Running the seed again deletes and recreates the demo restaurant.

To see changes arrive live, open each screen in its own window:

| Screen        | URL                                                 | User      |
| ------------- | --------------------------------------------------- | --------- |
| Online menu   | http://localhost:3000/r/bodegon-tano/palermo        | None      |
| Cashier       | http://localhost:3000/caja                          | `caja@`   |
| Kitchen       | http://localhost:3000/cocina                        | `cocina@` |
| Pickup screen | http://localhost:3000/pantalla/bodegon-tano/palermo | None      |

The floor plans and table QR codes are in Administración, under **Salones y mesas**.

| Branch    | Opening hours                                                             |
| --------- | ------------------------------------------------------------------------- |
| Palermo   | Every day, 9:00 to 23:30                                                  |
| Belgrano  | Tuesday to Sunday, 12:00 to 15:30 and 19:30 to 23:30, closed on Christmas |
| San Telmo | Every day, 12:00 to 23:00                                                 |

To test at any time, set `SEED_ALWAYS_OPEN=true` when running `pnpm db:seed`: the branches are loaded without opening hours. To watch the demo run on its own, set `DEMO_MODE=true` in `apps/api/.env`.

## Demo users

They all share the password in `SEED_DEMO_PASSWORD` (`demo-almacen-2026` by default).

| Role          | Email                     | Opens at  |
| ------------- | ------------------------- | --------- |
| Administrator | `admin@bodegontano.demo`  | `/admin`  |
| Cashier       | `caja@bodegontano.demo`   | `/caja`   |
| Waiter        | `mozo@bodegontano.demo`   | `/salon`  |
| Cook          | `cocina@bodegontano.demo` | `/cocina` |

- The administrator sees all three branches and switches between them in the panel. The others belong to Palermo, which also has `mozo2@` and `mozo3@`.
- Users of the other branches add `.belgrano` or `.santelmo` to the name, such as `caja.belgrano@bodegontano.demo` or `mozo2.santelmo@bodegontano.demo`.
- If `NEXT_PUBLIC_DEMO_PASSWORD` is set when building the web, the login shows one "Entrar como..." button per role. That password ends up in the page's public code: use it only for demos.

## Scripts

| Command                             | What it does                                      |
| ----------------------------------- | ------------------------------------------------- |
| `pnpm dev`                          | Runs shared (watch), API and web                  |
| `pnpm build`                        | Production build                                  |
| `pnpm lint` / `pnpm typecheck`      | ESLint and TypeScript across the monorepo         |
| `pnpm format` / `pnpm format:check` | Formats or checks with Prettier                   |
| `pnpm test`                         | Unit tests                                        |
| `pnpm test:e2e`                     | API e2e tests against `gastronomico_test`         |
| `pnpm test:e2e:web`                 | Browser e2e tests (API on port 4100, web on 3100) |
| `pnpm db:up`                        | Starts PostgreSQL and Redis in Docker             |
| `pnpm db:migrate` / `pnpm db:seed`  | Migrations and demo data                          |

## Testing and CI

- **Unit (Vitest):** business rules in `packages/shared` (state machine, prices, opening hours, permissions), the demo simulation, and web components and logic, such as the offline queue.
- **API e2e (Supertest and socket.io-client):** against a real PostgreSQL database, including sockets. The cache tests use a real Redis and are skipped without `REDIS_URL_TEST`.
- **Browser e2e (Playwright):** an online order across customer, cashier, kitchen and TV at once; QR orders; the waiter's full table flow; offline use and sync; app installation; and the admin on a phone.
- **CI (GitHub Actions):** every pull request and every push to `main` runs the format check, lint, typecheck, unit tests, API e2e, build and Playwright, with PostgreSQL and Redis as services.

## Deploy

Everything runs in Docker on a VPS shared with other portfolio projects, with Caddy handling HTTPS and a common PostgreSQL. Each push to `main` with green CI is deployed over SSH: new images, migrations and a final healthcheck. The database is backed up to R2 every day.

Details in [deploy/README.md](deploy/README.md) (in Spanish).
