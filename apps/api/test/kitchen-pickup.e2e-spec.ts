import {
  type CreatedPublicOrder,
  type KitchenOrder,
  type OrderDetail,
  type PickupBoard,
  type PickupBoardScreen,
} from '@gastro/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-kitchen';

describe('cocina y retiro (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let slowId: string;
  let fastId: string;

  const takeaway = async (productId = fastId): Promise<CreatedPublicOrder> => {
    const res = await ctx.http
      .post('/api/v1/public/orders')
      .send({
        branchId: s.branchId,
        type: 'TAKEAWAY',
        customerName: 'Ana',
        customerPhone: '11 5555-0000',
        items: [{ productId, quantity: 2, notes: 'sin sal' }],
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

  const setStatus = (id: string, status: string, as = s.as.CASHIER) =>
    ctx.http.patch(`/api/v1/orders/${id}/status`).set(as).send({ status });

  beforeAll(async () => {
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
    const cat = await ctx.prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    const product = (name: string, prepTimeMinutes: number) =>
      ctx.prisma.product.create({
        data: {
          restaurantId: s.restaurantId,
          categoryId: cat.id,
          name,
          basePrice: 5000,
          prepTimeMinutes,
        },
      });
    slowId = (await product('Pizza', 25)).id;
    fastId = (await product('Empanada', 8)).id;
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  describe('pantalla de cocina', () => {
    it('lista confirmados y en preparación, del más viejo al más nuevo', async () => {
      const pending = await takeaway();
      const first = await takeaway(slowId);
      const second = await takeaway();
      const firstId = await idOf(first);
      const secondId = await idOf(second);
      await setStatus(firstId, 'CONFIRMED').expect(200);
      await setStatus(secondId, 'CONFIRMED').expect(200);

      const res = await ctx.http
        .get(`/api/v1/branches/${s.branchId}/kitchen/orders`)
        .set(s.as.COOK)
        .expect(200);
      const orders = res.body as KitchenOrder[];
      expect(orders.map((o) => o.orderNumber)).toEqual([first.orderNumber, second.orderNumber]);
      expect(orders.some((o) => o.orderNumber === pending.orderNumber)).toBe(false);
      expect(orders[0]).toMatchObject({
        status: 'CONFIRMED',
        type: 'TAKEAWAY',
        customerName: 'Ana',
        estimatedMinutes: 25,
        modified: false,
        items: [{ productName: 'Pizza', quantity: 2, notes: 'sin sal', modifiers: [] }],
      });
      expect(orders[0]!.elapsedSeconds).toBeGreaterThanOrEqual(0);
      // Sin teléfono ni datos de cobro en la cocina.
      expect(orders[0]).not.toHaveProperty('customerPhone');
    });

    it('la cocina empieza y termina un pedido con el atajo', async () => {
      const order = await takeaway();
      const id = await idOf(order);
      await setStatus(id, 'CONFIRMED').expect(200);

      const started = await ctx.http
        .patch(`/api/v1/kitchen/orders/${id}/status`)
        .set(s.as.COOK)
        .send({ status: 'PREPARING' })
        .expect(200);
      expect((started.body as OrderDetail).status).toBe('PREPARING');
      const ready = await ctx.http
        .patch(`/api/v1/kitchen/orders/${id}/status`)
        .set(s.as.COOK)
        .send({ status: 'READY' })
        .expect(200);
      expect((ready.body as OrderDetail).readyAt).not.toBeNull();

      const list = await ctx.http
        .get(`/api/v1/branches/${s.branchId}/kitchen/orders`)
        .set(s.as.COOK)
        .expect(200);
      expect((list.body as KitchenOrder[]).some((o) => o.id === id)).toBe(false);
    });

    it('los cambios hechos sin conexión conservan su hora real', async () => {
      const id = await idOf(await takeaway());
      const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
      await ctx.prisma.order.update({
        where: { id },
        data: {
          createdAt: minutesAgo(30),
          statusHistory: { updateMany: { where: {}, data: { createdAt: minutesAgo(30) } } },
        },
      });
      const near = (iso: string | null, minutes: number) =>
        expect(Math.abs(new Date(iso!).getTime() - minutesAgo(minutes).getTime())).toBeLessThan(
          5_000,
        );
      const kitchen = (status: string, agoSeconds?: number) =>
        ctx.http
          .patch(`/api/v1/kitchen/orders/${id}/status`)
          .set(s.as.COOK)
          .send({ status, agoSeconds });

      const confirmed = await ctx.http
        .patch(`/api/v1/orders/${id}/status`)
        .set(s.as.CASHIER)
        .send({ status: 'CONFIRMED', agoSeconds: 20 * 60 })
        .expect(200);
      near((confirmed.body as OrderDetail).confirmedAt, 20);
      const list = await ctx.http
        .get(`/api/v1/branches/${s.branchId}/kitchen/orders`)
        .set(s.as.COOK)
        .expect(200);
      const card = (list.body as KitchenOrder[]).find((o) => o.id === id)!;
      // Confirmar tarde no es modificar.
      expect(card.modified).toBe(false);

      await kitchen('PREPARING', -1).expect(400);
      await kitchen('PREPARING', 86_401).expect(400);
      // Anterior a la confirmación: se ajusta al último paso.
      const started = await kitchen('PREPARING', 60 * 60).expect(200);
      expect((started.body as OrderDetail).preparingAt).toBe(
        (started.body as OrderDetail).confirmedAt,
      );
      const item = (started.body as OrderDetail).items[0]!;
      const ready = await ctx.http
        .patch(`/api/v1/kitchen/order-items/${item.id}/status`)
        .set(s.as.COOK)
        .send({ status: 'READY', agoSeconds: 8 * 60 })
        .expect(200);
      expect((ready.body as OrderDetail).status).toBe('READY');
      near((ready.body as OrderDetail).readyAt, 8);
      near((ready.body as OrderDetail).history.at(-1)!.createdAt, 8);

      const paid = await ctx.http
        .post(`/api/v1/orders/${id}/payment`)
        .set(s.as.CASHIER)
        .send({ method: 'CASH', agoSeconds: 5 * 60 })
        .expect(200);
      near((paid.body as OrderDetail).paidAt, 5);
    });

    it('marca como modificado un pedido confirmado al que le cambiaron los ítems', async () => {
      const order = await takeaway();
      const id = await idOf(order);
      await setStatus(id, 'CONFIRMED').expect(200);
      // Simula que la edición llega un rato después de confirmar.
      await ctx.prisma.order.update({
        where: { id },
        data: { confirmedAt: new Date(Date.now() - 60_000) },
      });
      await ctx.http
        .patch(`/api/v1/orders/${id}/items`)
        .set(s.as.CASHIER)
        .send({ items: [{ productId: slowId, quantity: 1 }] })
        .expect(200);
      const list = await ctx.http
        .get(`/api/v1/branches/${s.branchId}/kitchen/orders`)
        .set(s.as.COOK)
        .expect(200);
      const card = (list.body as KitchenOrder[]).find((o) => o.id === id)!;
      expect(card).toMatchObject({ modified: true, estimatedMinutes: 25 });
    });

    it('rechaza saltos de estado y roles que no son de cocina', async () => {
      const order = await takeaway();
      const id = await idOf(order);
      await ctx.http
        .patch(`/api/v1/kitchen/orders/${id}/status`)
        .set(s.as.COOK)
        .send({ status: 'PREPARING' })
        .expect(409);
      await ctx.http
        .patch(`/api/v1/kitchen/orders/${id}/status`)
        .set(s.as.COOK)
        .send({ status: 'DELIVERED' })
        .expect(400);
      await ctx.http
        .get(`/api/v1/branches/${s.branchId}/kitchen/orders`)
        .set(s.as.CASHIER)
        .expect(403);
      await ctx.http
        .patch(`/api/v1/kitchen/orders/${id}/status`)
        .set(s.as.WAITER)
        .send({ status: 'PREPARING' })
        .expect(403);
    });
  });

  describe('entrega por número y código', () => {
    const readyOrder = async () => {
      const order = await takeaway();
      const id = await idOf(order);
      await setStatus(id, 'CONFIRMED').expect(200);
      await setStatus(id, 'PREPARING', s.as.COOK).expect(200);
      await setStatus(id, 'READY', s.as.COOK).expect(200);
      return { order, id };
    };
    const pickupUrl = () => `/api/v1/branches/${s.branchId}/orders/pickup`;

    it('busca el pedido de hoy y lo entrega con el código correcto', async () => {
      const { order } = await readyOrder();
      const query = { orderNumber: order.orderNumber, pickupCode: order.pickupCode.toLowerCase() };
      const found = await ctx.http.get(pickupUrl()).query(query).set(s.as.CASHIER).expect(200);
      expect((found.body as OrderDetail).status).toBe('READY');

      const res = await ctx.http.post(pickupUrl()).set(s.as.CASHIER).send(query).expect(200);
      const delivered = res.body as OrderDetail;
      expect(delivered.status).toBe('DELIVERED');
      expect(delivered.history.at(-1)).toMatchObject({
        fromStatus: 'READY',
        toStatus: 'DELIVERED',
      });

      const again = await ctx.http.post(pickupUrl()).set(s.as.CASHIER).send(query).expect(409);
      expect(again.body.message).toContain('ya se entregó');
    });

    it('rechaza un código que no coincide o un número inexistente', async () => {
      const { order } = await readyOrder();
      const wrong = order.pickupCode === 'ZZZZ' ? 'YYYY' : 'ZZZZ';
      const res = await ctx.http
        .post(pickupUrl())
        .set(s.as.CASHIER)
        .send({ orderNumber: order.orderNumber, pickupCode: wrong })
        .expect(404);
      expect(res.body.message).toContain('no coincide');
      await ctx.http
        .post(pickupUrl())
        .set(s.as.CASHIER)
        .send({ orderNumber: 9999, pickupCode: order.pickupCode })
        .expect(404);
      await ctx.http
        .post(pickupUrl())
        .set(s.as.CASHIER)
        .send({ orderNumber: order.orderNumber, pickupCode: 'K0OL' })
        .expect(400);
    });

    it('no entrega pedidos que todavía no están listos ni de otro día', async () => {
      const order = await takeaway();
      await ctx.http
        .post(pickupUrl())
        .set(s.as.CASHIER)
        .send({ orderNumber: order.orderNumber, pickupCode: order.pickupCode })
        .expect(409);

      const { id, order: old } = await readyOrder();
      await ctx.prisma.order.update({
        where: { id },
        data: { businessDate: new Date('2020-01-01T00:00:00Z') },
      });
      await ctx.http
        .post(pickupUrl())
        .set(s.as.CASHIER)
        .send({ orderNumber: old.orderNumber, pickupCode: old.pickupCode })
        .expect(404);
    });

    it('la cocina no entrega', async () => {
      const { order } = await readyOrder();
      await ctx.http
        .post(pickupUrl())
        .set(s.as.COOK)
        .send({ orderNumber: order.orderNumber, pickupCode: order.pickupCode })
        .expect(403);
    });
  });

  describe('pantalla de retiro', () => {
    it('muestra solo números de hoy, sin datos personales', async () => {
      const confirmed = await takeaway();
      await setStatus(await idOf(confirmed), 'CONFIRMED').expect(200);
      const pending = await takeaway();

      const res = await ctx.http
        .get(`/api/v1/public/restaurants/${SLUG}/branches/centro/pickup-board`)
        .expect(200);
      const board = res.body as PickupBoardScreen;
      expect(board.branch.id).toBe(s.branchId);
      expect(board.restaurant.name).toBe(`R ${SLUG}`);
      expect(board.preparing).toContain(confirmed.orderNumber);
      expect(board.preparing).not.toContain(pending.orderNumber);
      expect(board.ready.length).toBeGreaterThan(0);
      expect(JSON.stringify(board)).not.toContain('Ana');

      const byId = await ctx.http
        .get(`/api/v1/public/branches/${s.branchId}/pickup-board`)
        .expect(200);
      expect(byId.body as PickupBoard).toEqual({ preparing: board.preparing, ready: board.ready });
    });

    it('responde 404 si la sucursal no existe', async () => {
      await ctx.http
        .get(`/api/v1/public/restaurants/${SLUG}/branches/nada/pickup-board`)
        .expect(404);
    });
  });
});
