import { type BranchView, businessDate, type PublicMenu } from '@gastro/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  authFor,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-branches';
const TZ = 'America/Argentina/Buenos_Aires';

describe('sucursales, horarios y disponibilidad (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let productId: string;
  let norteId: string;

  const api = (path: string) => `/api/v1${path}`;

  beforeAll(async () => {
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
    const cat = await ctx.prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    productId = (
      await ctx.prisma.product.create({
        data: { restaurantId: s.restaurantId, categoryId: cat.id, name: 'Tarta', basePrice: 4000 },
      })
    ).id;
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('administración crea y edita sucursales; el resto no', async () => {
    await ctx.http
      .post(api('/branches'))
      .set(s.as.CASHIER)
      .send({ name: 'Norte', slug: 'norte' })
      .expect(403);

    const created = await ctx.http
      .post(api('/branches'))
      .set(s.as.ADMIN)
      .send({ name: 'Norte', slug: 'norte', address: 'Calle 1' })
      .expect(201);
    const norte = created.body as BranchView;
    norteId = norte.id;
    expect(norte).toMatchObject({ slug: 'norte', isActive: true, isOpen: true, userCount: 1 });

    await ctx.http
      .post(api('/branches'))
      .set(s.as.ADMIN)
      .send({ name: 'Otra', slug: 'norte' })
      .expect(409);

    const edited = await ctx.http
      .patch(api(`/branches/${norteId}`))
      .set(s.as.ADMIN)
      .send({ phone: '11 4000-0000', acceptsOnline: false })
      .expect(200);
    expect(edited.body).toMatchObject({ phone: '11 4000-0000', acceptsOnline: false });

    const all = await ctx.http.get(api('/branches')).set(s.as.ADMIN).expect(200);
    expect(all.body.map((b: BranchView) => b.slug).sort()).toEqual(['centro', 'norte']);
    const mine = await ctx.http.get(api('/branches')).set(s.as.CASHIER).expect(200);
    expect(mine.body.map((b: BranchView) => b.slug)).toEqual(['centro']);
  });

  it('BranchAccessGuard: sin asignación la sucursal no existe', async () => {
    await ctx.http
      .get(api(`/branches/${norteId}`))
      .set(s.as.CASHIER)
      .expect(404);
    await ctx.http
      .get(api(`/branches/${norteId}/orders`))
      .set(s.as.CASHIER)
      .expect(404);
    await ctx.http
      .get(api(`/branches/${norteId}/areas`))
      .set(s.as.WAITER)
      .expect(404);
    await ctx.http
      .get(api(`/branches/${norteId}/kitchen/orders`))
      .set(s.as.COOK)
      .expect(404);
    await ctx.http.get(api('/branches/no-es-uuid/orders')).set(s.as.CASHIER).expect(400);

    // Asignado a Norte, sí entra.
    const user = await ctx.prisma.user.create({
      data: {
        restaurantId: s.restaurantId,
        email: `norte@${SLUG}.test`,
        fullName: 'Caja Norte',
        role: 'CASHIER',
        passwordHash: 'x',
        branches: { create: { branchId: norteId } },
      },
    });
    const asNorte = await authFor(ctx, user);
    await ctx.http
      .get(api(`/branches/${norteId}/orders`))
      .set(asNorte)
      .expect(200);
    await ctx.http
      .get(api(`/branches/${s.branchId}/orders`))
      .set(asNorte)
      .expect(404);

    // Una sucursal desactivada deja de existir para el personal, no para administración.
    await ctx.http
      .patch(api(`/branches/${norteId}`))
      .set(s.as.ADMIN)
      .send({ isActive: false })
      .expect(200);
    await ctx.http
      .get(api(`/branches/${norteId}/orders`))
      .set(asNorte)
      .expect(404);
    await ctx.http
      .get(api(`/branches/${norteId}/orders`))
      .set(s.as.ADMIN)
      .expect(200);
    await ctx.http
      .patch(api(`/branches/${norteId}`))
      .set(s.as.ADMIN)
      .send({ isActive: true })
      .expect(200);
  });

  it('reemplaza las franjas horarias y administra cierres', async () => {
    const hours = [
      { dayOfWeek: 5, opensAt: '20:00', closesAt: '01:30' },
      { dayOfWeek: 1, opensAt: '12:00', closesAt: '15:00' },
    ];
    await ctx.http
      .put(api(`/branches/${s.branchId}/opening-hours`))
      .set(s.as.CASHIER)
      .send({ hours })
      .expect(403);
    const saved = await ctx.http
      .put(api(`/branches/${norteId}/opening-hours`))
      .set(s.as.ADMIN)
      .send({ hours })
      .expect(200);
    expect(saved.body).toEqual([
      expect.objectContaining({ dayOfWeek: 1, opensAt: '12:00', closesAt: '15:00' }),
      expect.objectContaining({ dayOfWeek: 5, opensAt: '20:00', closesAt: '01:30' }),
    ]);
    await ctx.http
      .put(api(`/branches/${norteId}/opening-hours`))
      .set(s.as.ADMIN)
      .send({ hours: [{ dayOfWeek: 1, opensAt: '12:00', closesAt: '12:00' }] })
      .expect(400);

    const closure = await ctx.http
      .post(api(`/branches/${norteId}/closures`))
      .set(s.as.ADMIN)
      .send({ date: '2099-12-25', reason: 'Navidad' })
      .expect(201);
    await ctx.http
      .post(api(`/branches/${norteId}/closures`))
      .set(s.as.ADMIN)
      .send({ date: '2099-12-25' })
      .expect(409);
    const list = await ctx.http.get(api(`/branches/${norteId}/closures`)).set(s.as.ADMIN);
    expect(list.body).toEqual([{ id: closure.body.id, date: '2099-12-25', reason: 'Navidad' }]);
    await ctx.http
      .delete(api(`/branches/${norteId}/closures/${closure.body.id}`))
      .set(s.as.ADMIN)
      .expect(204);
  });

  it('cerrada: la carta lo indica y no acepta pedidos de clientes, sí del personal', async () => {
    const today = businessDate(new Date(), TZ);
    await ctx.prisma.branchClosure.create({
      data: { branchId: s.branchId, date: new Date(`${today}T00:00:00Z`), reason: 'Inventario' },
    });

    const menu = await ctx.http
      .get(api(`/public/restaurants/${SLUG}/branches/centro/menu`))
      .expect(200);
    expect((menu.body as PublicMenu).branch).toMatchObject({ isOpen: false, nextOpening: null });

    const rejected = await ctx.http
      .post(api('/public/orders'))
      .send({
        branchId: s.branchId,
        type: 'TAKEAWAY',
        customerName: 'Ana',
        customerPhone: '11 5555-0000',
        items: [{ productId, quantity: 1 }],
      })
      .expect(409);
    expect(rejected.body.details).toMatchObject({ code: 'BRANCH_CLOSED' });

    await ctx.http
      .post(api(`/branches/${s.branchId}/orders`))
      .set(s.as.CASHIER)
      .send({ type: 'TAKEAWAY', customerName: 'Mostrador', items: [{ productId, quantity: 1 }] })
      .expect(201);

    await ctx.prisma.branchClosure.deleteMany({ where: { branchId: s.branchId } });
    const reopened = await ctx.http.get(api(`/public/restaurants/${SLUG}/branches/centro/menu`));
    expect(reopened.body.branch.isOpen).toBe(true);
  });

  it('la disponibilidad por sucursal pisa la global solo en esa sucursal', async () => {
    const off = await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.COOK)
      .send({ isAvailable: false, branchId: s.branchId })
      .expect(200);
    expect(off.body.isAvailable).toBe(false);
    await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.COOK)
      .send({ isAvailable: false, branchId: norteId })
      .expect(404);

    const here = await ctx.http
      .get(api(`/products?branchId=${s.branchId}`))
      .set(s.as.CASHIER)
      .expect(200);
    expect(here.body[0].isAvailable).toBe(false);
    const global = await ctx.http.get(api('/products')).set(s.as.ADMIN).expect(200);
    expect(global.body[0].isAvailable).toBe(true);
    const norte = await ctx.http
      .get(api(`/products?branchId=${norteId}`))
      .set(s.as.ADMIN)
      .expect(200);
    expect(norte.body[0].isAvailable).toBe(true);

    const menu = await ctx.http.get(api(`/public/restaurants/${SLUG}/branches/centro/menu`));
    expect(menu.body.categories[0].products[0].isAvailable).toBe(false);

    const order = await ctx.http
      .post(api('/public/orders'))
      .send({
        branchId: s.branchId,
        type: 'TAKEAWAY',
        customerName: 'Ana',
        customerPhone: '11 5555-0000',
        items: [{ productId, quantity: 1 }],
      })
      .expect(409);
    expect(order.body.details).toEqual([expect.objectContaining({ code: 'PRODUCT_UNAVAILABLE' })]);

    await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.CASHIER)
      .send({ isAvailable: true, branchId: s.branchId })
      .expect(200);
  });

  it('cambiar la disponibilidad general la aplica a todas las sucursales', async () => {
    await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.ADMIN)
      .send({ isAvailable: true, branchId: norteId })
      .expect(200);
    await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.ADMIN)
      .send({ isAvailable: false })
      .expect(200);

    for (const branchId of [s.branchId, norteId]) {
      const res = await ctx.http
        .get(api(`/products?branchId=${branchId}`))
        .set(s.as.ADMIN)
        .expect(200);
      expect(res.body[0].isAvailable).toBe(false);
    }
    expect(await ctx.prisma.branchProductAvailability.count({ where: { productId } })).toBe(0);

    await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.ADMIN)
      .send({ isAvailable: true })
      .expect(200);
  });
});
