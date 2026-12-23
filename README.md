# Bodegón Tano

Sistema de gestión gastronómica. Demo: https://bodegontano.alexis-cruz.website

Plataforma para que restaurantes gestionen pedidos en el salón, para retirar y online: carta pública por QR,
pantalla de cocina en tiempo real y pantalla de pedidos listos. Proyecto de portfolio fullstack.

**Stack:** Next.js (App Router), NestJS, Socket.IO, PostgreSQL + Prisma, Redis, TypeScript estricto, pnpm + Turborepo.

> Estado: **Etapas 0 a 6 completas** (MVP, tiempo real, salón y mesas, multi-sucursal, resumen del día, QR en
> PDF, apps instalables y modo claro).

![Demo: pedido online, caja, cocina, pantalla de retiro y entrega con código](.github/media/demo.gif)

El recorrido del GIF: el cliente pide desde la carta, la caja confirma, la cocina lo empieza y lo marca listo,
la pantalla de retiro y el celular del cliente se enteran al instante, y el mostrador lo entrega con número y
código. Nada se recarga: todo llega por socket.

## Qué hace

- **Carta pública** por sucursal (`/r/[restaurante]/[sucursal]`) y por QR de mesa (`/m/[qrToken]`), con
  variantes, adicionales, notas y disponibilidad en vivo. Fuera del horario de la sucursal muestra el local
  cerrado, cuándo abre y no toma pedidos.
- **Pedidos** para mesa, para retirar u online, con máquina de estados compartida entre API y web
  (pendiente, confirmado, en preparación, listo, entregado, cancelado).
- **Caja y salón**: confirmar, modificar, cancelar y cobrar; entrega por número + código de 4 caracteres.
- **Cocina (KDS)**: tickets por orden de llegada con reloj contra el tiempo estimado, avisos de nuevo,
  modificado y demorado, sonido para pedidos nuevos, atajos de teclado y estado por ítem (tocar un ítem lo
  pasa a preparando y a listo; con todos listos, el pedido queda listo).
- **Seguimiento del cliente** (`/pedido/[token]`) y **pantalla de retiro** para la TV del local
  (`/pantalla/[restaurante]/[sucursal]`), sin datos personales.
- **Salón y mesas**: plano en vivo para el mozo con estados (libre, ocupada, reservada), mesas propias,
  pedidos que se suman a la sesión de la mesa con su total, transferencias entre mesas y cierre que avisa si
  falta entregar algo. La caja puede cerrar la mesa registrando el cobro de lo pendiente. Un pedido por QR en
  una mesa libre la abre sola.
- **Multi-sucursal**: selector de sucursal en el panel, usuarios asignados a una o más sucursales (validado
  en la API), horarios con franjas que cruzan medianoche, cierres excepcionales y disponibilidad de
  productos por sucursal.
- **Historial** con filtros por fecha, estado, tipo, mozo, mesa y cobro (guardados en la URL) y detalle con
  línea de tiempo.
- **Administración**: carta, sucursales, salones con editor visual del plano (arrastrar, forma, tamaño,
  rotación y capacidad), QR por mesa, usuarios y roles.
- **Apps instalables (PWA)**: una por rol (Administración, Caja, Salón y Cocina) y una por sucursal para el
  cliente, con un banner para instalarlas. Requieren HTTPS. En iPhone y iPad el banner muestra los
  pasos, porque iOS no permite abrir la instalación desde un botón.
- **Demo viva**: tres sucursales que trabajan solas (pedidos, cocina, cobros y mesas) y vuelven a los datos
  iniciales cada medianoche.
- **Uso sin conexión**: las pantallas abren con lo último guardado, un aviso muestra el corte y los cambios de
  la cocina y la caja se envían solos al volver.

## Arquitectura

```mermaid
flowchart LR
  subgraph Clientes
    C[Celular del cliente<br/>carta y seguimiento]
    S[Personal<br/>caja, salón, cocina, admin]
    TV[TV de retiro]
  end

  subgraph VPS["VPS (Docker)"]
    CADDY[Caddy<br/>TLS y proxy]
    WEB[Next.js<br/>SSR + React Query]
    subgraph API["NestJS /api/v1"]
      REST[Controladores REST<br/>Zod + guards por rol]
      DOM[Servicios de dominio<br/>transiciones del pedido]
      EV((EventEmitter2<br/>orders.changed))
      GW[Gateway Socket.IO<br/>/realtime]
    end
    PG[(PostgreSQL<br/>Prisma)]
    RD[(Redis<br/>caché de la carta)]
  end

  C & S & TV --> CADDY
  CADDY -- "/" --> WEB
  CADDY -- "/api/*" --> REST
  CADDY -- "/socket.io" --> GW
  WEB -- SSR --> REST
  REST --> DOM --> PG
  DOM -. lecturas de carta .-> RD
  DOM -- "después del commit" --> EV --> GW
  GW -. rooms .-> C & S & TV
```

- El dominio no conoce Socket.IO: cada cambio de un pedido se publica como evento **después** de que la
  transacción se confirma, y el gateway lo reparte por rooms.
- `packages/shared` tiene los esquemas Zod, la máquina de estados, los nombres de eventos y rooms: la API y
  la web validan y tipan con lo mismo.

## Caché

Redis guarda por 5 minutos lo que se lee mucho y cambia poco: la carta por sucursal, los horarios y los listados
de categorías, adicionales y productos. Cada escritura de carta, sucursales o restaurante invalida todo lo de ese
restaurante antes de responder, así que un cambio de precio o de disponibilidad se ve en la lectura siguiente.

- No se guardan pedidos, cocina, salón, sesiones ni usuarios; "abierto ahora" se calcula en cada pedido.
- Es opcional: sin `REDIS_URL`, o si Redis se cae, la API lee de PostgreSQL. `/api/v1/health` muestra el estado
  en `cache` (`ok`, `down` u `off`).

## Tiempo real

Socket.IO en el namespace `/realtime` (path `/socket.io`, mismo origen que la web).

| Room                  | Quién entra                                  | Recibe                                              |
| --------------------- | -------------------------------------------- | --------------------------------------------------- |
| `branch:{id}:kitchen` | Cocina y admin, al conectar con su JWT       | `order.created`, `order.updated`, cambios de estado |
| `branch:{id}:staff`   | Caja, mozos y admin, al conectar con su JWT  | Eventos de pedidos y de mesas de la sucursal        |
| `branch:{id}:pickup`  | Pantalla de retiro, con `join` público       | `pickup.board_updated` (solo números)               |
| `order:{token}`       | Página de seguimiento, con `join` y su token | `order.status_changed`                              |

- El personal se autentica en el handshake (`auth.token`); si el token venció, el cliente lo renueva y
  reconecta solo.
- La web usa los eventos para invalidar las consultas de React Query. Si el socket se corta, aparece un
  aviso, se vuelve a polling y al reconectar se refresca todo.

## Sin conexión

| Sin conexión                                                 | Qué pasa                                             |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| Ver, recargar o reabrir pantallas ya usadas                  | Funciona con lo último guardado                      |
| Cambiar estados en cocina, confirmar, entregar y cobrar      | Queda en cola y se envía al volver                   |
| Pedido nuevo (personal o cliente)                            | Se bloquea; el ticket, el carrito y los datos quedan |
| Mesas, cancelar, modificar ítems, entregar por código, admin | Necesita conexión                                    |

- El estado sale de `/api/v1/health`, no solo del navegador: una red sin salida al servidor también es "sin
  conexión".
- Las pantallas las guarda el service worker (`public/sw.js`, solo en el build de producción); los datos
  operativos, IndexedDB por 24 horas y hasta que la persona sale. Los tokens nunca se guardan.
- La cola (`lib/outbox`) envía en orden, desde una sola pestaña y con la hora real de cada cambio. Si el
  servidor rechaza uno, consulta el pedido: si ya está así lo da por hecho; si no, gana el servidor y el cambio
  queda para revisar.
- Tampoco salen solos los cambios de más de 30 minutos ni los cobros cuyo total cambió: piden "Enviar igual" o
  "Descartar".

## Demo viva

Con `DEMO_MODE=true` la API simula al personal y a los clientes de las tres sucursales (`modules/demo`). Usa los
mismos servicios que las pantallas, así que cada acción pasa por los permisos, queda en el historial y llega por
socket.

| Quién    | Qué hace solo                                                                              |
| -------- | ------------------------------------------------------------------------------------------ |
| Clientes | Piden online o por QR dentro del horario, con más movimiento al almuerzo y a la cena       |
| Caja     | Confirma, rechaza algunos pedidos simulados, carga los de mostrador, cobra y entrega       |
| Cocina   | Prepara ítem por ítem: la mayoría a tiempo, una parte con demora y nunca más de 38 minutos |
| Mozos    | Abren mesas, toman el pedido, lo llevan, suman postres o bebidas y cierran cuando se cobró |

- **Si alguien entra con un usuario, sus tareas pasan a ser manuales**: solo las de ese usuario. La simulación las
  retoma cuando toca Salir o unos 20 minutos después de cerrar la pantalla. Administración no frena nada.
- Los pedidos online de una persona real nunca se rechazan solos.
- 20 minutos después del cierre se termina, cobra y entrega lo pendiente. Lo que esté a cargo de una persona queda
  como ella lo deje.
- **Reinicio diario**: a la medianoche de Argentina se borra todo, incluidas las imágenes subidas a R2, y se
  vuelve a cargar el seed. Los IDs y los QR no cambian.

## Estructura

```
apps/
  api/        NestJS: API REST /api/v1, gateway Socket.IO, Prisma, auth JWT + refresh rotativo
  web/        Next.js: carta pública, seguimiento, pantalla de retiro y panel del personal (diseño "Mise")
    e2e/      Playwright: flujo completo con cliente, caja, cocina y TV a la vez, y salón del mozo
packages/
  shared/     Enums, esquemas Zod, máquina de estados del pedido, eventos y rooms de tiempo real
  config/     tsconfig y ESLint compartidos
deploy/       Docker Compose de la VPS (Caddy + Postgres compartidos), deploy y backup
Dockerfile    Imágenes de producción: api, migrate y web
```

## Cómo correrlo

Requisitos: Node 22, pnpm 9 (`corepack enable`) y Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:up          # PostgreSQL (bases gastronomico_dev y gastronomico_test) y Redis en Docker
pnpm db:migrate     # aplica las migraciones
pnpm db:seed        # tres sucursales, usuarios, carta con fotos y pedidos de los últimos 7 días
pnpm dev            # web en http://localhost:3000, API en http://localhost:4000
```

Si ya tenés otro PostgreSQL en el puerto 5432, creá un `.env` en la raíz con `POSTGRES_HOST_PORT=5435`
y ajustá el puerto en `DATABASE_URL` / `DATABASE_URL_TEST` de `apps/api/.env`.

- Swagger: http://localhost:4000/api/docs
- Healthcheck: http://localhost:4000/api/v1/health

### Probar el flujo

Abrí cada pantalla en una ventana distinta (o en otro navegador) para ver los cambios en vivo:

| Pantalla           | URL                                                 |
| ------------------ | --------------------------------------------------- |
| Carta online       | http://localhost:3000/r/bodegon-tano/palermo        |
| Carta con horarios | http://localhost:3000/r/bodegon-tano/belgrano       |
| Caja               | http://localhost:3000/caja (usuario `caja@`)        |
| Cocina             | http://localhost:3000/cocina (usuario `cocina@`)    |
| Pantalla de retiro | http://localhost:3000/pantalla/bodegon-tano/palermo |

El plano y los QR de cada salón están en Administración, Salones y mesas. Las fotos se cargan solo con R2
configurado.

| Sucursal  | Horario                                                                   |
| --------- | ------------------------------------------------------------------------- |
| Palermo   | Todos los días de 9:00 a 23:30                                            |
| Belgrano  | Martes a domingo de 12:00 a 15:30 y de 19:30 a 23:30, cerrada por Navidad |
| San Telmo | Todos los días de 12:00 a 23:00                                           |

Para probar a cualquier hora, `SEED_ALWAYS_OPEN=true pnpm db:seed` carga las sucursales sin horarios. Para ver la
demo moverse sola, `DEMO_MODE=true` en `apps/api/.env`.

### Usuarios demo

Todos usan la contraseña definida en `SEED_DEMO_PASSWORD` (por defecto `demo-almacen-2026`).

| Rol            | Email                     | Entra a   |
| -------------- | ------------------------- | --------- |
| Administración | `admin@bodegontano.demo`  | `/admin`  |
| Caja           | `caja@bodegontano.demo`   | `/caja`   |
| Mozo           | `mozo@bodegontano.demo`   | `/salon`  |
| Cocina         | `cocina@bodegontano.demo` | `/cocina` |

Son los de Palermo, que además tiene `mozo2@` y `mozo3@`. En las otras sucursales, el nombre lleva el sufijo
`.belgrano` o `.santelmo`: por ejemplo, `caja.belgrano@bodegontano.demo` o `mozo2.santelmo@bodegontano.demo`.

Con `NEXT_PUBLIC_DEMO_PASSWORD` definida al compilar la web, el login muestra botones para entrar con un clic como
Administración, Caja, Mozo o Cocina. Esa contraseña queda en el código público de la página: es solo para la demo.

El admin ve las tres sucursales y cambia entre ellas desde el panel; el resto, solo las asignadas.

## Scripts

| Comando                            | Qué hace                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm dev`                         | Levanta shared (watch), API y web                                             |
| `pnpm lint` / `pnpm typecheck`     | ESLint y TypeScript en todo el monorepo                                       |
| `pnpm test`                        | Tests unitarios (Vitest)                                                      |
| `pnpm test:e2e`                    | Tests e2e de la API (Supertest y socket.io-client) contra `gastronomico_test` |
| `pnpm test:e2e:web`                | Playwright: QR, cocina y retiro de punta a punta (API en :4100, web en :3100) |
| `pnpm build`                       | Build de producción                                                           |
| `pnpm db:migrate` / `pnpm db:seed` | Migraciones y datos de demo                                                   |

## Auth

- Access token JWT de 15 min, solo en memoria del navegador.
- Refresh token opaco en cookie `httpOnly` + `SameSite=Lax` (+ `Secure` en producción), guardado como hash
  y **rotado** en cada uso. Reusar un token ya rotado (fuera de una ventana de 30 s) revoca todas las sesiones.
- Guards globales: `JwtAuthGuard` (con `@Public()` para excepciones) y `RolesGuard` (`@Roles(...)`).
  El gateway de Socket.IO valida el mismo JWT en el handshake.
- Rate limiting en login/refresh y endpoints públicos, Helmet, CORS restringido, errores con formato
  `{ statusCode, error, message, details? }`.

## Despliegue

Todo en Docker en una VPS compartida: Caddy y PostgreSQL comunes al portfolio, API y web del proyecto; CI/CD
con GitHub Actions (lint, typecheck, tests unitarios, e2e de API, build y Playwright). Ver
[deploy/README.md](deploy/README.md).
