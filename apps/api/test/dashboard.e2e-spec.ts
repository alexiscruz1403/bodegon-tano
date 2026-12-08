import { type DashboardSummary, type OrderStatus } from '@gastro/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-dashboard';
const OTHER = 'e2e-dashboard-other';
const DAY = '2026-03-10';

describe('dashboard (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let other: Seeded;
  let empanadaId: string;
  let pizzaId: string;
  let orderNumber = 0;

  const url = (branchId = s.branchId, date = DAY) =>
    `/api/v1/branches/${branchId}/dashboard?date=${date}`;

  const order = async (
    status: OrderStatus,
    items: { productId: string; name: string; quantity: number; unit: number }[],
    prep?: { from: string; to: string },
  ) => {
    const total = items.reduce((sum, i) => sum + i.quantity * i.unit, 0);
    orderNumber += 1;
    await ctx.prisma.order.create({
      data: {
        branchId: s.branchId,
        orderNumber,
        businessDate: new Date(`${DAY}T00:00:00Z`),
        pickupCode: 'AB12',
        type: 'TAKEAWAY',
        source: 'STAFF',
        status,
        subtotal: total,
        total,
        createdAt: new Date(`${DAY}T15:00:00Z`),
        preparingAt: prep ? new Date(prep.from) : null,
        readyAt: prep ? new Date(prep.to) : null,
        items: {
          create: items.map((i) => ({
            productId: i.productId,
            productName: i.name,
            unitPrice: i.unit,
            quantity: i.quantity,
            subtotal: i.quantity * i.unit,
          })),
        },
      },
    });
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
    other = await seedRestaurant(ctx, OTHER);
    const cat = await ctx.prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    const product = async (name: string) =>
      (
        await ctx.prisma.product.create({
          data: { restaurantId: s.restaurantId, categoryId: cat.id, name, basePrice: 1000 },
        })
      ).id;
    empanadaId = await product('Empanada');
    pizzaId = await product('Pizza');

    const empanadas = (quantity: number) => ({
      productId: empanadaId,
      name: 'Empanada',
      quantity,
      unit: 1000,
    });
    const pizza = { productId: pizzaId, name: 'Pizza', quantity: 1, unit: 8000 };
    await order('DELIVERED', [empanadas(6)], {
      from: `${DAY}T15:00:00Z`,
      to: `${DAY}T15:10:00Z`,
    });
    await order('READY', [empanadas(2), pizza], {
      from: `${DAY}T16:00:00Z`,
      to: `${DAY}T16:20:00Z`,
    });
    await order('CANCELLED', [empanadas(12)]);
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await wipeRestaurant(ctx.prisma, OTHER);
    await ctx.app.close();
  });

  it('resume el día de la sucursal para el admin', async () => {
    const res = await ctx.http.get(url()).set(s.as.ADMIN).expect(200);
    const body = res.body as DashboardSummary;
    expect(body).toMatchObject({
      date: DAY,
      ordersCount: 2,
      cancelledCount: 1,
      revenue: '16000.00',
      avgTicket: '8000.00',
      avgPrepMinutes: 15,
    });
    expect(body.topProducts).toEqual([
      { productName: 'Empanada', quantity: 8, revenue: '8000.00' },
      { productName: 'Pizza', quantity: 1, revenue: '8000.00' },
    ]);
    expect(body.byStatus).toMatchObject({ DELIVERED: 1, READY: 1, CANCELLED: 1 });
  });

  it('un día sin pedidos devuelve ceros', async () => {
    const res = await ctx.http.get(url(s.branchId, '2026-03-11')).set(s.as.ADMIN).expect(200);
    expect(res.body).toMatchObject({ ordersCount: 0, avgTicket: null, topProducts: [] });
  });

  it('solo el admin puede verlo', async () => {
    await ctx.http.get(url()).set(s.as.COOK).expect(403);
    await ctx.http.get(url()).set(s.as.CASHIER).expect(403);
  });

  it('no expone sucursales de otro restaurante', async () => {
    await ctx.http.get(url(other.branchId)).set(s.as.ADMIN).expect(404);
  });

  it('valida la fecha', async () => {
    await ctx.http.get(url(s.branchId, '10-03-2026')).set(s.as.ADMIN).expect(400);
  });
});
