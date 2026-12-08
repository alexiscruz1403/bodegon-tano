import {
  type KitchenOrder,
  type OrderDetail,
  type OrderSummary,
  type Paginated,
} from '@gastro/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-operations';

describe('cobro, estado por ítem e historial (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let pizzaId: string;
  let flanId: string;
  let tableId: string;

  const api = (path: string) => `/api/v1${path}`;

  const order = async (body: Record<string, unknown>, as = s.as.CASHIER): Promise<OrderDetail> =>
    (
      await ctx.http
        .post(api(`/branches/${s.branchId}/orders`))
        .set(as)
        .send(body)
        .expect(201)
    ).body;

  const counter = () =>
    order({
      type: 'TAKEAWAY',
      customerName: 'Mostrador',
      items: [
        { productId: pizzaId, quantity: 1 },
        { productId: flanId, quantity: 2 },
      ],
    });

  const setStatus = (id: string, status: string, as = s.as.ADMIN) =>
    ctx.http
      .patch(api(`/orders/${id}/status`))
      .set(as)
      .send({ status })
      .expect(200);

  const list = async (query: string): Promise<Paginated<OrderSummary>> =>
    (
      await ctx.http
        .get(api(`/branches/${s.branchId}/orders?${query}`))
        .set(s.as.ADMIN)
        .expect(200)
    ).body;

  beforeAll(async () => {
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
    const cat = await ctx.prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    const product = (name: string) =>
      ctx.prisma.product.create({
        data: { restaurantId: s.restaurantId, categoryId: cat.id, name, basePrice: 5000 },
      });
    pizzaId = (await product('Pizza')).id;
    flanId = (await product('Flan')).id;
    tableId = (
      await ctx.prisma.table.create({
        data: { branchId: s.branchId, areaId: s.areaId, label: '1', qrToken: 'e2e-operations-1' },
      })
    ).id;
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('registra el cobro una sola vez, solo caja o administración', async () => {
    const o = await counter();
    await ctx.http
      .post(api(`/orders/${o.id}/payment`))
      .set(s.as.WAITER)
      .send({ method: 'CASH' })
      .expect(403);
    const paid = await ctx.http
      .post(api(`/orders/${o.id}/payment`))
      .set(s.as.CASHIER)
      .send({ method: 'TRANSFER' })
      .expect(200);
    expect(paid.body).toMatchObject({ paymentStatus: 'PAID', paymentMethod: 'TRANSFER' });
    expect(paid.body.paidAt).toEqual(expect.any(String));
    await ctx.http
      .post(api(`/orders/${o.id}/payment`))
      .set(s.as.CASHIER)
      .send({ method: 'CASH' })
      .expect(409);

    // Cobrar no marca el pedido como "modificado" en la cocina.
    const kitchen = await ctx.http
      .get(api(`/branches/${s.branchId}/kitchen/orders`))
      .set(s.as.COOK)
      .expect(200);
    expect(kitchen.body.find((k: KitchenOrder) => k.id === o.id)?.modified).toBe(false);
  });

  it('marcar ítems lleva el pedido a preparación y, con todo listo, a listo', async () => {
    const o = await counter();
    const [pizza, flan] = o.items;
    await ctx.http
      .patch(api(`/kitchen/order-items/${pizza!.id}/status`))
      .set(s.as.CASHIER)
      .send({ status: 'PREPARING' })
      .expect(403);

    const started = await ctx.http
      .patch(api(`/kitchen/order-items/${pizza!.id}/status`))
      .set(s.as.COOK)
      .send({ status: 'PREPARING' })
      .expect(200);
    expect(started.body.status).toBe('PREPARING');

    const kitchen = await ctx.http
      .get(api(`/branches/${s.branchId}/kitchen/orders`))
      .set(s.as.COOK);
    const card = kitchen.body.find((k: KitchenOrder) => k.id === o.id);
    expect(card.items.map((i: { status: string }) => i.status)).toEqual(['PREPARING', 'PENDING']);

    await ctx.http
      .patch(api(`/kitchen/order-items/${pizza!.id}/status`))
      .set(s.as.COOK)
      .send({ status: 'READY' })
      .expect(200);
    const done = await ctx.http
      .patch(api(`/kitchen/order-items/${flan!.id}/status`))
      .set(s.as.COOK)
      .send({ status: 'READY' })
      .expect(200);
    expect(done.body.status).toBe('READY');
    expect(done.body.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      'CONFIRMED',
      'PREPARING',
      'READY',
    ]);

    await ctx.http
      .patch(api(`/kitchen/order-items/${flan!.id}/status`))
      .set(s.as.COOK)
      .send({ status: 'PENDING' })
      .expect(409);
  });

  it('terminar el pedido entero da por listos sus ítems', async () => {
    const o = await counter();
    await setStatus(o.id, 'PREPARING');
    const ready = await setStatus(o.id, 'READY');
    expect(ready.body.items.map((i: { status: string }) => i.status)).toEqual(['READY', 'READY']);
  });

  it('cierra la mesa cobrando lo que falta; el mozo no puede cobrar', async () => {
    const first = await order({
      type: 'DINE_IN',
      tableId,
      items: [{ productId: pizzaId, quantity: 1 }],
    });
    const second = await order({
      type: 'DINE_IN',
      tableId,
      items: [{ productId: flanId, quantity: 1 }],
    });
    await ctx.http
      .post(api(`/orders/${first.id}/payment`))
      .set(s.as.CASHIER)
      .send({ method: 'CARD' })
      .expect(200);
    for (const o of [first, second]) {
      await setStatus(o.id, 'PREPARING');
      await setStatus(o.id, 'READY');
      await setStatus(o.id, 'DELIVERED');
    }

    const session = await ctx.http
      .get(api(`/tables/${tableId}/sessions/current`))
      .set(s.as.CASHIER)
      .expect(200);
    expect(session.body).toMatchObject({ total: '10000.00', unpaidTotal: '5000.00' });

    await ctx.http
      .post(api(`/tables/${tableId}/sessions/current/close`))
      .set(s.as.WAITER)
      .send({ paymentMethod: 'CASH' })
      .expect(403);
    await ctx.http
      .post(api(`/tables/${tableId}/sessions/current/close`))
      .set(s.as.CASHIER)
      .send({ paymentMethod: 'CASH' })
      .expect(204);

    const orders = await ctx.prisma.order.findMany({
      where: { id: { in: [first.id, second.id] } },
      orderBy: { orderNumber: 'asc' },
    });
    expect(orders.map((o) => [o.paymentStatus, o.paymentMethod])).toEqual([
      ['PAID', 'CARD'],
      ['PAID', 'CASH'],
    ]);
  });

  it('el mozo cierra sin cobrar', async () => {
    const o = await order(
      { type: 'DINE_IN', tableId, items: [{ productId: flanId, quantity: 1 }] },
      s.as.ADMIN,
    );
    await setStatus(o.id, 'PREPARING');
    await setStatus(o.id, 'READY');
    await setStatus(o.id, 'DELIVERED');
    await ctx.http
      .post(api(`/tables/${tableId}/sessions/current/close`))
      .set(s.as.ADMIN)
      .expect(204);
    const after = await ctx.prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(after.paymentStatus).toBe('UNPAID');
  });

  it('filtra el historial por fecha, mesa, mozo y cobro', async () => {
    const all = await list('limit=100');
    const today = all.data[0]!.businessDate;

    expect((await list(`from=${today}&to=${today}`)).meta.total).toBe(all.meta.total);
    expect((await list('from=2000-01-01&to=2000-01-02')).meta.total).toBe(0);

    const atTable = await list(`tableId=${tableId}`);
    expect(atTable.meta.total).toBe(3);
    expect(atTable.data.every((o) => o.table?.id === tableId)).toBe(true);

    const paid = await list('paymentStatus=PAID');
    expect(paid.data.every((o) => o.paymentStatus === 'PAID')).toBe(true);
    expect(paid.meta.total).toBe(3);

    const waiterId = (
      await ctx.prisma.user.findFirstOrThrow({ where: { email: `waiter@${SLUG}.test` } })
    ).id;
    expect((await list(`waiterId=${waiterId}`)).meta.total).toBe(0);

    await ctx.http
      .get(api(`/branches/${s.branchId}/orders?from=ayer`))
      .set(s.as.ADMIN)
      .expect(400);
  });
});
