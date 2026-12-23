import { randomUUID } from 'node:crypto';
import { businessDate } from '@gastro/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoResetService } from '../src/modules/demo/demo-reset.service';
import { DemoSimulatorService } from '../src/modules/demo/demo-simulator.service';
import { customerPhone } from '../src/modules/demo/people';
import { productId } from '../src/modules/demo/seed/catalog.data';
import { RESTAURANT_ID, demoId } from '../src/modules/demo/seed/ids';
import { seedDemo } from '../src/modules/demo/seed/seed-demo';
import { OrdersService } from '../src/modules/orders/orders.service';
import { R2Storage } from '../src/modules/uploads/r2-storage';
import { type TestContext, createTestApp } from './fixtures';

/** La demo viva con el reloj adelantado: solo se simula la fecha, no los temporizadores. */

const MINUTE = 60_000;
const PASSWORD = 'clave-de-prueba-larga';
/** Un viernes con las tres sucursales abiertas a la noche. */
const DAY = '2026-11-20';
const at = (time: string, day = DAY) => new Date(`${day}T${time}:00-03:00`);
const branch = (slug: string) => demoId('branch', slug);
const user = (name: string) => demoId('user', `${name}@bodegontano.demo`);

describe('demo viva (e2e)', () => {
  let ctx: TestContext;
  let simulator: DemoSimulatorService;

  const run = async (from: string, to: string, stepMinutes = 1) => {
    for (let t = at(from).getTime(); t <= at(to).getTime(); t += stepMinutes * MINUTE) {
      vi.setSystemTime(t);
      await simulator.tick(stepMinutes * MINUTE);
    }
  };
  const today = () => new Date(`${DAY}T00:00:00Z`);
  const login = (userId: string) =>
    ctx.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: randomUUID(),
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * MINUTE),
      },
    });
  const online = async (slug: string, phone = customerPhone(Math.random)) => {
    const { trackingToken } = await ctx.app.get(OrdersService).createPublic({
      branchId: branch(slug),
      type: 'TAKEAWAY',
      customerName: 'Lucía',
      customerPhone: phone,
      notes: null,
      items: [{ productId: productId('tostado'), modifierOptionIds: [], quantity: 1, notes: null }],
    });
    return trackingToken;
  };
  const statusOf = async (trackingToken: string) =>
    (await ctx.prisma.order.findUniqueOrThrow({ where: { trackingToken } })).status;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: at('19:00') });
    ctx = await createTestApp();
    simulator = ctx.app.get(DemoSimulatorService);
  });
  afterAll(async () => {
    vi.useRealTimers();
    await ctx.app.close();
  });
  beforeEach(async () => {
    vi.setSystemTime(at('19:00'));
    await seedDemo(ctx.prisma, { password: PASSWORD, r2: null, history: false });
  });

  it('una noche completa: hay movimiento y no queda nada abierto ni sin cobrar', async () => {
    await run('20:30', '23:58', 2);

    const orders = await ctx.prisma.order.findMany({
      where: { businessDate: today() },
      include: { items: true, tableSession: true },
    });
    for (const slug of ['palermo', 'belgrano', 'san-telmo']) {
      const own = orders.filter((o) => o.branchId === branch(slug));
      expect(own.length, slug).toBeGreaterThan(8);
      const cancelled = own.filter((o) => o.status === 'CANCELLED').length;
      expect(cancelled, slug).toBeLessThanOrEqual(own.length / 2);
    }
    for (const o of orders) {
      expect(['DELIVERED', 'CANCELLED']).toContain(o.status);
      if (o.status === 'CANCELLED') continue;
      expect(o.paymentStatus).toBe('PAID');
      const cooking = (o.readyAt!.getTime() - o.confirmedAt!.getTime()) / MINUTE;
      expect(cooking).toBeGreaterThan(1);
      expect(cooking).toBeLessThanOrEqual(40);
    }
    // Nadie llega con el local por cerrar (San Telmo, 23:00; las otras, 23:30).
    const last = (slug: string) =>
      Math.max(...orders.filter((o) => o.branchId === branch(slug)).map((o) => +o.createdAt));
    expect(last('san-telmo')).toBeLessThanOrEqual(at('22:30').getTime());
    expect(last('palermo')).toBeLessThanOrEqual(at('23:00').getTime());

    expect(await ctx.prisma.tableSession.count({ where: { closedAt: null } })).toBe(0);
    expect(await ctx.prisma.table.count({ where: { status: { not: 'AVAILABLE' } } })).toBe(0);
    // Las mesas no se levantan apenas les llega la comida.
    const stays = orders.flatMap((o) =>
      o.tableSession && o.deliveredAt && o.createdAt < at('21:45')
        ? [(+o.tableSession.closedAt! - +o.deliveredAt) / MINUTE]
        : [],
    );
    expect(stays.length).toBeGreaterThan(0);
    expect(Math.min(...stays)).toBeGreaterThanOrEqual(18);
  }, 120_000);

  it('fuera de horario no entra nadie', async () => {
    // Belgrano descansa entre las 15:30 y las 19:30; San Telmo abre 12:00.
    await run('16:00', '19:00', 5);
    await run('09:30', '11:55', 5);
    const count = (slug: string) =>
      ctx.prisma.order.count({ where: { branchId: branch(slug), businessDate: today() } });
    expect(await count('belgrano')).toBe(0);
    const early = await ctx.prisma.order.count({
      where: { branchId: branch('san-telmo'), createdAt: { gte: at('00:00'), lt: at('12:00') } },
    });
    expect(early).toBe(0);
  }, 60_000);

  it('con la caja en uso sus pedidos esperan; las otras sucursales siguen y al salir retoma', async () => {
    vi.setSystemTime(at('20:00'));
    const session = await login(user('caja'));
    const mine = await online('palermo', '11 5555 0000');
    const other = await online('san-telmo', '11 5555 0000');
    await run('20:01', '20:15');
    expect(await statusOf(mine)).toBe('PENDING');
    expect(await statusOf(other)).not.toBe('PENDING');

    await ctx.prisma.refreshToken.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    await run('20:16', '20:17');
    expect(await statusOf(mine)).not.toBe('PENDING');
  }, 60_000);

  it('una sesión abandonada deja de contar; la de administración nunca cuenta', async () => {
    vi.setSystemTime(at('20:00'));
    await login(user('caja'));
    await login(user('admin'));
    const order = await online('palermo', '11 5555 0000');
    await run('20:01', '20:19', 3);
    expect(await statusOf(order)).toBe('PENDING');
    await run('20:21', '20:22');
    expect(await statusOf(order)).not.toBe('PENDING');
  }, 60_000);

  it('con un cocinero en uso nada avanza en su cocina', async () => {
    vi.setSystemTime(at('20:00'));
    await login(user('cocina'));
    await login(user('caja'));
    await run('20:01', '20:18', 2);
    const cooked = await ctx.prisma.order.count({
      where: { branchId: branch('palermo'), businessDate: today(), preparingAt: { not: null } },
    });
    expect(cooked).toBe(0);
  }, 60_000);

  it('con un mozo en uso, sus mesas no avanzan y las de los demás sí', async () => {
    vi.setSystemTime(at('20:00'));
    await login(user('mozo'));
    const open = (label: string, waiter: string) =>
      ctx.prisma.tableSession.create({
        data: {
          tableId: demoId('table', 'palermo', label),
          waiterId: user(waiter),
          guests: 2,
          openedAt: new Date(),
        },
      });
    const mine = await open('1', 'mozo');
    const other = await open('8', 'mozo2');
    await run('20:01', '20:10');
    const orders = (tableSessionId: string) =>
      ctx.prisma.order.count({ where: { tableSessionId } });
    expect(await orders(mine.id)).toBe(0);
    expect(await orders(other.id)).toBe(1);
  }, 60_000);

  it('al cambiar el día vuelve a los datos del seed y borra solo las imágenes subidas', async () => {
    const seedKey = `gastronomico-dev/products/${productId('flan')}/`;
    const stored = new Set<string>([
      'gastronomico-dev/products/subida/1.webp',
      'gastronomico-dev/restaurants/x/logo/1.png',
    ]);
    const list = vi
      .spyOn(R2Storage.prototype, 'list')
      .mockImplementation(async (prefix) => [...stored].filter((k) => k.startsWith(prefix)));
    const put = vi.spyOn(R2Storage.prototype, 'put').mockImplementation(async (key) => {
      stored.add(key);
    });
    const remove = vi.spyOn(R2Storage.prototype, 'removeMany').mockImplementation(async (keys) => {
      for (const k of keys) stored.delete(k);
    });
    const reset = ctx.app.get(DemoResetService);
    const tables = () =>
      ctx.prisma.table.findMany({ select: { id: true, qrToken: true }, orderBy: { id: 'asc' } });
    const before = await tables();
    await ctx.prisma.product.update({
      where: { id: productId('flan') },
      data: { name: 'Otro nombre' },
    });
    await login(user('caja'));

    vi.setSystemTime(at('23:59'));
    expect(await reset.resetIfNeeded()).toBe(false);
    vi.setSystemTime(at('00:01', '2026-11-21'));
    expect(await reset.resetIfNeeded()).toBe(true);
    expect(await reset.resetIfNeeded()).toBe(false);

    const flan = await ctx.prisma.product.findUniqueOrThrow({ where: { id: productId('flan') } });
    expect(flan.name).toBe('Flan casero');
    expect(flan.imageUrl).toContain(seedKey);
    expect(await tables()).toEqual(before);
    expect(await ctx.prisma.refreshToken.count({ where: { userId: user('caja') } })).toBe(0);
    const restaurant = await ctx.prisma.restaurant.findUniqueOrThrow({
      where: { id: RESTAURANT_ID },
    });
    expect(businessDate(restaurant.createdAt, restaurant.timezone)).toBe('2026-11-21');
    expect(put).toHaveBeenCalled();
    expect([...stored].some((k) => k.includes('subida') || k.includes('logo'))).toBe(false);
    expect([...stored].some((k) => k.startsWith(seedKey))).toBe(true);
    for (const spy of [list, put, remove]) spy.mockRestore();
  }, 60_000);
});
