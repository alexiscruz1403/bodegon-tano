import { type PublicMenu } from '@gastro/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-cache';
const REDIS_URL = process.env.REDIS_URL_TEST;
const api = (path: string) => `/api/v1${path}`;

describe.skipIf(!REDIS_URL)('caché con Redis (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let productId: string;

  const menu = async () =>
    (await ctx.http.get(api(`/public/restaurants/${SLUG}/branches/centro/menu`)).expect(200))
      .body as PublicMenu;
  const product = async () => (await menu()).categories[0]!.products[0]!;

  beforeAll(async () => {
    process.env.REDIS_URL = REDIS_URL;
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
    const category = await ctx.prisma.category.create({
      data: { restaurantId: s.restaurantId, name: 'Comidas' },
    });
    productId = (
      await ctx.prisma.product.create({
        data: {
          restaurantId: s.restaurantId,
          categoryId: category.id,
          name: 'Tarta',
          basePrice: 4000,
        },
      })
    ).id;
    await vi.waitFor(
      async () => expect((await ctx.http.get(api('/health'))).body.cache).toBe('ok'),
      { timeout: 5_000 },
    );
  });

  afterAll(async () => {
    process.env.REDIS_URL = '';
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('sirve la carta guardada hasta que alguien la edita por la API', async () => {
    expect((await product()).basePrice).toBe('4000.00');
    // Un cambio por fuera de la API no invalida: prueba que la segunda lectura sale de la caché.
    await ctx.prisma.product.update({ where: { id: productId }, data: { basePrice: 4500 } });
    expect((await product()).basePrice).toBe('4000.00');

    await ctx.http
      .patch(api(`/products/${productId}`))
      .set(s.as.ADMIN)
      .send({ basePrice: 5000 })
      .expect(200);
    expect((await product()).basePrice).toBe('5000.00');
  });

  it('la disponibilidad se ve en la carta y en los listados enseguida', async () => {
    const list = async () =>
      (
        await ctx.http
          .get(api(`/products?branchId=${s.branchId}`))
          .set(s.as.CASHIER)
          .expect(200)
      ).body[0].isAvailable as boolean;
    expect(await list()).toBe(true);
    await ctx.http
      .patch(api(`/products/${productId}/availability`))
      .set(s.as.COOK)
      .send({ isAvailable: false, branchId: s.branchId })
      .expect(200);
    expect(await list()).toBe(false);
    expect((await product()).isAvailable).toBe(false);
  });

  it('las escrituras responden con lo recién guardado', async () => {
    await ctx.http.get(api('/categories')).set(s.as.ADMIN).expect(200);
    const created = await ctx.http
      .post(api('/categories'))
      .set(s.as.ADMIN)
      .send({ name: 'Bebidas' })
      .expect(201);
    expect(created.body.name).toBe('Bebidas');
    const list = await ctx.http.get(api('/categories')).set(s.as.ADMIN).expect(200);
    expect(list.body).toHaveLength(2);
  });

  it('un cambio de horario abre o cierra la carta en la lectura siguiente', async () => {
    expect((await menu()).branch.isOpen).toBe(true);
    const setHours = (hours: unknown[]) =>
      ctx.http
        .put(api(`/branches/${s.branchId}/opening-hours`))
        .set(s.as.ADMIN)
        .send({ hours })
        .expect(200);
    // Una franja de un minuto a tres días de hoy: ahora está cerrada.
    const dayOfWeek = (new Date().getUTCDay() + 3) % 7;
    await setHours([{ dayOfWeek, opensAt: '12:00', closesAt: '12:01' }]);
    expect((await menu()).branch.isOpen).toBe(false);
    await setHours([]);
    expect((await menu()).branch.isOpen).toBe(true);
  });
});
