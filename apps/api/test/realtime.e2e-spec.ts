import { type AddressInfo } from 'node:net';
import {
  type CreatedPublicOrder,
  type JoinAck,
  type OrderEventPayload,
  type PickupBoard,
  REALTIME_NAMESPACE,
  REALTIME_PATH,
  type TrackingEventPayload,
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

const SLUG = 'e2e-realtime';

describe('tiempo real (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let url: string;
  let productId: string;
  const sockets: Socket[] = [];

  const token = (role: keyof Seeded['as']) => s.as[role].Authorization.replace('Bearer ', '');

  /** Conecta y espera el `ready` (personal) o el `connect` (anónimo). */
  const connect = (auth?: { token: string }): Promise<Socket> =>
    new Promise((resolve, reject) => {
      const socket = io(url, {
        path: REALTIME_PATH,
        addTrailingSlash: false,
        auth,
        transports: ['websocket'],
      });
      sockets.push(socket);
      socket.once(auth ? 'ready' : 'connect', () => resolve(socket));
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

  /** Verifica que el evento no llegue en una ventana corta. */
  const silent = (socket: Socket, event: string, ms = 400): Promise<boolean> =>
    new Promise((resolve) => {
      const handler = () => resolve(false);
      socket.once(event, handler);
      setTimeout(() => {
        socket.off(event, handler);
        resolve(true);
      }, ms);
    });

  const placeOrder = async (): Promise<CreatedPublicOrder> => {
    const res = await ctx.http
      .post('/api/v1/public/orders')
      .send({
        branchId: s.branchId,
        type: 'TAKEAWAY',
        customerName: 'Ana',
        customerPhone: '11 5555-0000',
        items: [{ productId, quantity: 1 }],
      })
      .expect(201);
    return res.body as CreatedPublicOrder;
  };

  const idOf = async (o: CreatedPublicOrder) =>
    (
      await ctx.prisma.order.findUniqueOrThrow({
        where: { trackingToken: o.trackingToken },
        select: { id: true },
      })
    ).id;

  beforeAll(async () => {
    ctx = await createTestApp();
    await ctx.app.listen(0);
    const { port } = ctx.app.getHttpServer().address() as AddressInfo;
    url = `http://127.0.0.1:${port}${REALTIME_NAMESPACE}`;
    s = await seedRestaurant(ctx, SLUG);
    const cat = await ctx.prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    productId = (
      await ctx.prisma.product.create({
        data: { restaurantId: s.restaurantId, categoryId: cat.id, name: 'Tarta', basePrice: 7000 },
      })
    ).id;
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) socket.disconnect();
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('rechaza un token inválido en el handshake', async () => {
    await expect(connect({ token: 'no-es-un-jwt' })).rejects.toThrow('unauthorized');
  });

  it('avisa a caja el pedido nuevo y a cocina recién cuando se confirma', async () => {
    const cashier = await connect({ token: token('CASHIER') });
    const cook = await connect({ token: token('COOK') });

    const created = next<OrderEventPayload>(cashier, 'order.created');
    const cookQuiet = silent(cook, 'order.created');
    const order = await placeOrder();
    expect(await created).toMatchObject({
      event: 'order.created',
      branchId: s.branchId,
      orderNumber: order.orderNumber,
      from: null,
      to: 'PENDING',
    });
    expect(await cookQuiet).toBe(true);

    const toKitchen = next<OrderEventPayload>(cook, 'order.status_changed');
    await ctx.http
      .patch(`/api/v1/orders/${await idOf(order)}/status`)
      .set(s.as.CASHIER)
      .send({ status: 'CONFIRMED' })
      .expect(200);
    const payload = await toKitchen;
    expect(payload).toMatchObject({ from: 'PENDING', to: 'CONFIRMED' });
    expect(payload).not.toHaveProperty('trackingToken');
  });

  it('el cliente sigue su pedido y la pantalla de retiro se actualiza', async () => {
    const order = await placeOrder();
    const id = await idOf(order);

    const client = await connect();
    const joined = await client.emitWithAck('join', {
      room: 'order',
      trackingToken: order.trackingToken,
    });
    expect(joined as JoinAck).toEqual({ ok: true });

    const screen = await connect();
    expect(await screen.emitWithAck('join', { room: 'pickup', branchId: s.branchId })).toEqual({
      ok: true,
    });

    const tracked = next<TrackingEventPayload>(client, 'order.status_changed');
    const board = next<PickupBoard>(screen, 'pickup.board_updated');
    await ctx.http
      .patch(`/api/v1/orders/${id}/status`)
      .set(s.as.CASHIER)
      .send({ status: 'CONFIRMED' })
      .expect(200);

    const status = await tracked;
    expect(status).toMatchObject({ orderNumber: order.orderNumber, to: 'CONFIRMED' });
    expect(status).not.toHaveProperty('orderId');
    expect((await board).preparing).toContain(order.orderNumber);
  });

  it('no deja entrar a rooms del personal ni a pedidos inexistentes', async () => {
    const anon = await connect();
    expect(await anon.emitWithAck('join', { room: 'kitchen', branchId: s.branchId })).toMatchObject(
      { ok: false },
    );
    expect(
      await anon.emitWithAck('join', {
        room: 'order',
        trackingToken: '7c1e4f1a-4c36-4c1f-9e8f-1a2b3c4d5e6f',
      }),
    ).toMatchObject({ ok: false });

    const quiet = silent(anon, 'order.created');
    await placeOrder();
    expect(await quiet).toBe(true);
  });
});
