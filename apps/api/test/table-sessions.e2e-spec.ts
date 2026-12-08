import { type AddressInfo } from 'node:net';
import { JwtService } from '@nestjs/jwt';
import {
  type AccessTokenPayload,
  type DiningArea,
  type FloorEventPayload,
  type OrderDetail,
  REALTIME_NAMESPACE,
  REALTIME_PATH,
  type TableSessionDetail,
} from '@gastro/shared';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-sessions';

describe('sesiones de mesa (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let url: string;
  let productId: string;
  let otherWaiter: { Authorization: string };
  let waiterId: string;
  const tables: Record<string, { id: string; qrToken: string }> = {};
  const sockets: Socket[] = [];

  const api = (path: string) => `/api/v1${path}`;

  const staffOrder = (as: { Authorization: string }, tableId: string) =>
    ctx.http
      .post(api(`/branches/${s.branchId}/orders`))
      .set(as)
      .send({ type: 'DINE_IN', tableId, items: [{ productId, quantity: 2 }] });

  const setStatus = (orderId: string, status: string, as = s.as.ADMIN) =>
    ctx.http
      .patch(api(`/orders/${orderId}/status`))
      .set(as)
      .send({ status })
      .expect(200);

  const current = async (tableId: string): Promise<TableSessionDetail> =>
    (
      await ctx.http
        .get(api(`/tables/${tableId}/sessions/current`))
        .set(s.as.CASHIER)
        .expect(200)
    ).body;

  const tableView = async (label: string) => {
    const res = await ctx.http.get(api(`/branches/${s.branchId}/areas`)).set(s.as.CASHIER);
    return (res.body as DiningArea[]).flatMap((a) => a.tables).find((t) => t.label === label)!;
  };

  const connect = (token: string): Promise<Socket> =>
    new Promise((resolve, reject) => {
      const socket = io(url, {
        path: REALTIME_PATH,
        addTrailingSlash: false,
        auth: { token },
        transports: ['websocket'],
      });
      sockets.push(socket);
      socket.once('ready', () => resolve(socket));
      socket.once('connect_error', reject);
    });

  const next = <T>(socket: Socket, event: string, timeoutMs = 3_000): Promise<T> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`sin evento ${event}`)), timeoutMs);
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });

  beforeAll(async () => {
    ctx = await createTestApp();
    await ctx.app.listen(0);
    const { port } = ctx.app.getHttpServer().address() as AddressInfo;
    url = `http://127.0.0.1:${port}${REALTIME_NAMESPACE}`;
    s = await seedRestaurant(ctx, SLUG);
    const { prisma } = ctx;
    for (const label of ['1', '2', '3', '4', '5']) {
      tables[label] = await prisma.table.create({
        data: { branchId: s.branchId, areaId: s.areaId, label, qrToken: `e2e-sessions-${label}` },
        select: { id: true, qrToken: true },
      });
    }
    const cat = await prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    productId = (
      await prisma.product.create({
        data: {
          restaurantId: s.restaurantId,
          categoryId: cat.id,
          name: 'Milanesa',
          basePrice: 8500,
        },
      })
    ).id;
    waiterId = (await prisma.user.findFirstOrThrow({ where: { email: `waiter@${SLUG}.test` } })).id;
    const other = await prisma.user.create({
      data: {
        restaurantId: s.restaurantId,
        email: `waiter2@${SLUG}.test`,
        fullName: 'Otro mozo',
        role: 'WAITER',
        passwordHash: 'x',
        branches: { create: { branchId: s.branchId } },
      },
    });
    const payload: AccessTokenPayload = {
      sub: other.id,
      role: 'WAITER',
      restaurantId: s.restaurantId,
    };
    otherWaiter = { Authorization: `Bearer ${await ctx.app.get(JwtService).signAsync(payload)}` };
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) socket.disconnect();
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('el mozo abre una mesa libre, queda asignado y otro mozo no la puede operar', async () => {
    const { http } = ctx;
    const t1 = tables['1']!.id;
    const cashierSocket = await connect(s.as.CASHIER.Authorization.replace('Bearer ', ''));
    const opened = next<FloorEventPayload>(cashierSocket, 'table.session_opened');

    const session = await http
      .post(api(`/tables/${t1}/sessions`))
      .set(s.as.WAITER)
      .send({ guests: 3 })
      .expect(201);
    expect(session.body).toMatchObject({ guests: 3, waiter: { id: waiterId }, total: '0.00' });
    expect(await opened).toMatchObject({ branchId: s.branchId, tableIds: [t1] });

    const view = await tableView('1');
    expect(view).toMatchObject({
      status: 'OCCUPIED',
      assignedWaiter: { id: waiterId },
      session: { guests: 3, pendingCount: 0 },
    });

    await http
      .post(api(`/tables/${t1}/sessions`))
      .set(s.as.WAITER)
      .send({ guests: 2 })
      .expect(409);
    await staffOrder(otherWaiter, t1).expect(403);
    await http
      .post(api(`/tables/${t1}/sessions/current/close`))
      .set(otherWaiter)
      .expect(403);
    await http
      .patch(api(`/tables/${t1}/waiter`))
      .set(otherWaiter)
      .send({
        waiterId: (
          await ctx.prisma.user.findFirstOrThrow({ where: { email: `waiter2@${SLUG}.test` } })
        ).id,
      })
      .expect(403);
    await http
      .get(api(`/tables/${t1}/sessions/current`))
      .set(s.as.COOK)
      .expect(403);
  });

  it('los pedidos de la mesa se suman a la sesión y bloquean el cierre hasta entregarse', async () => {
    const { http } = ctx;
    const t1 = tables['1']!.id;
    const order = (await staffOrder(s.as.WAITER, t1).expect(201)).body as OrderDetail;
    const qr = await http
      .post(api('/public/orders'))
      .send({
        branchId: s.branchId,
        type: 'DINE_IN',
        qrToken: tables['1']!.qrToken,
        items: [{ productId, quantity: 1 }],
      })
      .expect(201);

    const session = await current(t1);
    expect(session.orders).toHaveLength(2);
    expect(session.total).toBe('25500.00');
    // El pedido QR entra a la sesión con el mozo de la mesa.
    expect(session.orders.every((o) => o.waiter?.id === waiterId)).toBe(true);
    expect((await tableView('1')).session).toMatchObject({ pendingCount: 1 });

    const blocked = await http
      .post(api(`/tables/${t1}/sessions/current/close`))
      .set(s.as.WAITER)
      .expect(409);
    expect(blocked.body.message).toContain(`#${order.orderNumber}`);

    await setStatus(order.id, 'PREPARING');
    await setStatus(order.id, 'READY');
    expect((await tableView('1')).session).toMatchObject({ readyCount: 1 });
    await setStatus(order.id, 'DELIVERED', s.as.WAITER);
    const qrId = (
      await ctx.prisma.order.findUniqueOrThrow({
        where: { trackingToken: qr.body.trackingToken },
      })
    ).id;
    await http
      .post(api(`/orders/${qrId}/cancel`))
      .set(s.as.CASHIER)
      .send({ reason: 'Se fueron' })
      .expect(200);
    expect((await current(t1)).total).toBe('17000.00');

    await http
      .post(api(`/tables/${t1}/sessions/current/close`))
      .set(s.as.WAITER)
      .expect(204);
    expect(await tableView('1')).toMatchObject({ status: 'AVAILABLE', session: null });
    await http
      .get(api(`/tables/${t1}/sessions/current`))
      .set(s.as.WAITER)
      .expect(404);
  });

  it('un pedido QR desde una mesa libre o reservada abre la sesión', async () => {
    const { http } = ctx;
    const t2 = tables['2']!;
    await http
      .patch(api(`/tables/${t2.id}/status`))
      .set(s.as.CASHIER)
      .send({ status: 'RESERVED' })
      .expect(200);
    await http
      .post(api('/public/orders'))
      .send({
        branchId: s.branchId,
        type: 'DINE_IN',
        qrToken: t2.qrToken,
        items: [{ productId, quantity: 1 }],
      })
      .expect(201);
    const view = await tableView('2');
    expect(view.status).toBe('OCCUPIED');
    expect(view.session).toMatchObject({ pendingCount: 1, waiter: null });
    await http
      .patch(api(`/tables/${t2.id}/status`))
      .set(s.as.CASHIER)
      .send({ status: 'AVAILABLE' })
      .expect(409);

    // Mesa sin dueño: cualquier mozo la puede tomar.
    await http
      .patch(api(`/tables/${t2.id}/waiter`))
      .set(s.as.WAITER)
      .send({ waiterId })
      .expect(200);
    expect((await tableView('2')).session?.waiter?.id).toBe(waiterId);
  });

  it('transfiere algunos pedidos o la mesa entera, con registro en el historial', async () => {
    const { http } = ctx;
    const [t3, t4, t5] = [tables['3']!.id, tables['4']!.id, tables['5']!.id];
    await http
      .post(api(`/tables/${t3}/sessions`))
      .set(s.as.CASHIER)
      .send({ guests: 4 })
      .expect(201);
    const a = (await staffOrder(s.as.CASHIER, t3).expect(201)).body as OrderDetail;
    const b = (await staffOrder(s.as.CASHIER, t3).expect(201)).body as OrderDetail;

    // Destino ocupado: no se puede.
    await http
      .post(api(`/tables/${t3}/transfer`))
      .set(s.as.CASHIER)
      .send({ targetTableId: tables['2']!.id })
      .expect(409);

    const cashierSocket = await connect(s.as.CASHIER.Authorization.replace('Bearer ', ''));
    const moved = next<FloorEventPayload>(cashierSocket, 'order.transferred');
    const partial = await http
      .post(api(`/tables/${t3}/transfer`))
      .set(s.as.CASHIER)
      .send({ targetTableId: t4, orderIds: [b.id] })
      .expect(200);
    expect(partial.body.table.label).toBe('4');
    expect(partial.body.orders.map((o: { id: string }) => o.id)).toEqual([b.id]);
    expect(await moved).toMatchObject({ tableIds: [t3, t4], orderIds: [b.id] });
    expect((await current(t3)).orders.map((o) => o.id)).toEqual([a.id]);

    const detail = await http
      .get(api(`/orders/${b.id}`))
      .set(s.as.CASHIER)
      .expect(200);
    expect(detail.body.table.label).toBe('4');
    expect(detail.body.history.at(-1)).toMatchObject({
      fromStatus: 'CONFIRMED',
      toStatus: 'CONFIRMED',
      note: 'Transferido de mesa 3 a mesa 4.',
    });

    const whole = await http
      .post(api(`/tables/${t3}/transfer`))
      .set(s.as.CASHIER)
      .send({ targetTableId: t5 })
      .expect(200);
    expect(whole.body).toMatchObject({ guests: 4, table: { label: '5' } });
    expect(await tableView('3')).toMatchObject({ status: 'AVAILABLE', session: null });
    expect((await tableView('5')).status).toBe('OCCUPIED');

    await http
      .post(api(`/tables/${t5}/transfer`))
      .set(s.as.CASHIER)
      .send({ targetTableId: t3, orderIds: [b.id] })
      .expect(400);
  });

  it('el mozo solo confirma pedidos de sus mesas', async () => {
    const { http } = ctx;
    const qr = await http
      .post(api('/public/orders'))
      .send({
        branchId: s.branchId,
        type: 'DINE_IN',
        qrToken: tables['3']!.qrToken,
        items: [{ productId, quantity: 1 }],
      })
      .expect(201);
    const id = (
      await ctx.prisma.order.findUniqueOrThrow({ where: { trackingToken: qr.body.trackingToken } })
    ).id;
    // La mesa 3 quedó libre y sin dueño: el primer mozo que la toma la opera.
    await http
      .patch(api(`/tables/${tables['3']!.id}/waiter`))
      .set(otherWaiter)
      .send({
        waiterId: (
          await ctx.prisma.user.findFirstOrThrow({ where: { email: `waiter2@${SLUG}.test` } })
        ).id,
      })
      .expect(200);
    await http
      .patch(api(`/orders/${id}/status`))
      .set(s.as.WAITER)
      .send({ status: 'CONFIRMED' })
      .expect(403);
    await setStatus(id, 'CONFIRMED', otherWaiter);
  });
});
