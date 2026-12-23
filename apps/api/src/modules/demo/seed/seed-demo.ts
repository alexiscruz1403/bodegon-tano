import * as argon2 from 'argon2';
import { fromTime } from '../../../common/branch-schedule.service';
import { type Prisma, type PrismaClient } from '../../../generated/prisma/client';
import { type R2Storage } from '../../uploads/r2-storage';
import { loadMenu } from '../menu';
import { ADMIN, BRANCHES, DEMO_DOMAIN, type SeedUser } from './branches.data';
import { CATEGORIES, GROUPS, type GroupKey, PRODUCTS, categoryId, productId } from './catalog.data';
import { type HistoryBranch, buildHistory } from './history';
import { RESTAURANT_ID, demoId, demoQrToken } from './ids';
import { uploadSeedImages } from './images';

type Tx = Prisma.TransactionClient;

export const RESTAURANT_SLUG = 'bodegon-tano';
/** Lo toman el seed manual y el reinicio diario para no pisarse. */
const SEED_LOCK = 20_261_223;

export interface SeedOptions {
  password: string;
  r2: R2Storage | null;
  /** Sin horarios ni cierres: las sucursales están siempre abiertas (tests). */
  alwaysOpen?: boolean;
  /** Pedidos de los días anteriores. */
  history?: boolean;
  /** El reinicio diario vuelve a mirar esto con el candado tomado, por si otro proceso ya lo hizo. */
  skipIf?: (tx: Tx) => Promise<boolean>;
}

export interface SeedSummary {
  users: number;
  products: number;
  images: number;
  tables: number;
  orders: number;
}

const userId = (u: SeedUser) => demoId('user', u.email);
const branchIdOf = (slug: string) => demoId('branch', slug);

/**
 * Borra el restaurante demo y lo vuelve a crear, todo en una transacción: quien está navegando ve
 * los datos viejos hasta que están los nuevos. null si `skipIf` dijo que no hacía falta.
 */
export async function seedDemo(
  prisma: PrismaClient,
  { password, r2, alwaysOpen = false, history: withHistory = true, skipIf }: SeedOptions,
): Promise<SeedSummary | null> {
  if (password.length < 10) {
    throw new Error('Definí SEED_DEMO_PASSWORD (10+ caracteres) en apps/api/.env');
  }
  const [images, passwordHash] = await Promise.all([uploadSeedImages(r2), argon2.hash(password)]);

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SEED_LOCK})`;
      if (await skipIf?.(tx)) return null;
      await wipe(tx);
      const now = new Date();
      await tx.restaurant.create({
        data: {
          id: RESTAURANT_ID,
          name: 'Bodegón Tano',
          slug: RESTAURANT_SLUG,
          phone: '+54 11 4000-0000',
          email: `hola@${DEMO_DOMAIN}`,
          // De acá sale qué día se cargaron los datos (ver DemoResetService).
          createdAt: now,
        },
      });
      await createCatalog(tx, images);
      const branches = await createBranches(tx, passwordHash, alwaysOpen, now);
      const history = buildHistory(withHistory ? branches : [], now, Math.random);
      await tx.tableSession.createMany({ data: history.sessions });
      await tx.order.createMany({ data: history.orders });
      await tx.orderItem.createMany({ data: history.items });
      await tx.orderItemModifier.createMany({ data: history.modifiers });
      await tx.orderStatusHistory.createMany({ data: history.statuses });
      await tx.orderCounter.createMany({ data: history.counters });
      return {
        users: 1 + BRANCHES.reduce((n, b) => n + b.staff.length + b.waiters.length, 0),
        products: PRODUCTS.length,
        images: images.size,
        tables: branches.reduce((n, b) => n + b.tables.length, 0),
        orders: history.orders.length,
      };
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}

/** Por id o por slug: la base puede tener el restaurante de un seed anterior a los ids fijos. */
async function wipe(tx: Tx): Promise<void> {
  const restaurants = await tx.restaurant.findMany({
    where: { OR: [{ id: RESTAURANT_ID }, { slug: RESTAURANT_SLUG }] },
    select: { id: true },
  });
  if (restaurants.length === 0) return;
  const restaurantId = { in: restaurants.map((r) => r.id) };
  const branches = await tx.branch.findMany({ where: { restaurantId }, select: { id: true } });
  const branchId = { in: branches.map((b) => b.id) };

  await tx.order.deleteMany({ where: { branchId } });
  await tx.orderCounter.deleteMany({ where: { branchId } });
  await tx.tableSession.deleteMany({ where: { table: { branchId } } });
  await tx.table.deleteMany({ where: { branchId } });
  await tx.diningArea.deleteMany({ where: { branchId } });
  await tx.product.deleteMany({ where: { restaurantId } });
  await tx.modifierGroup.deleteMany({ where: { restaurantId } });
  await tx.category.deleteMany({ where: { restaurantId } });
  await tx.user.deleteMany({ where: { restaurantId } });
  await tx.branch.deleteMany({ where: { restaurantId } });
  await tx.restaurant.deleteMany({ where: { id: restaurantId } });
}

async function createCatalog(tx: Tx, images: Map<string, string>): Promise<void> {
  const restaurantId = RESTAURANT_ID;
  await tx.category.createMany({
    data: CATEGORIES.map((c, sortOrder) => ({
      id: categoryId(c.key),
      restaurantId,
      name: c.name,
      description: c.description,
      sortOrder,
    })),
  });

  const groupId = (key: string) => demoId('group', key);
  const groups = Object.keys(GROUPS) as GroupKey[];
  await tx.modifierGroup.createMany({
    data: groups.map((key) => ({
      id: groupId(key),
      restaurantId,
      name: GROUPS[key].name,
      minSelect: GROUPS[key].min,
      maxSelect: GROUPS[key].max,
    })),
  });
  await tx.modifierOption.createMany({
    data: groups.flatMap((key) => {
      const options: readonly (readonly [string, number, boolean?])[] = GROUPS[key].options;
      return options.map(([name, priceDelta, unavailable], sortOrder) => ({
        id: demoId('option', key, name),
        groupId: groupId(key),
        name,
        priceDelta,
        isAvailable: !unavailable,
        sortOrder,
      }));
    }),
  });

  await tx.product.createMany({
    data: PRODUCTS.map((p, sortOrder) => ({
      id: productId(p.key),
      restaurantId,
      categoryId: categoryId(p.category),
      name: p.name,
      description: p.description,
      basePrice: p.price,
      imageUrl: images.get(p.key) ?? null,
      prepTimeMinutes: p.prep,
      sortOrder,
      isAvailable: !p.unavailable,
    })),
  });
  await tx.productVariant.createMany({
    data: PRODUCTS.flatMap((p) =>
      (p.variants ?? []).map(([name, price, isDefault], sortOrder) => ({
        id: demoId('variant', p.key, name),
        productId: productId(p.key),
        name,
        price,
        isDefault: isDefault ?? false,
        sortOrder,
      })),
    ),
  });
  await tx.productModifierGroup.createMany({
    data: PRODUCTS.flatMap((p) =>
      (p.groups ?? []).map((key, sortOrder) => ({
        productId: productId(p.key),
        groupId: groupId(key),
        sortOrder,
      })),
    ),
  });
}

async function createBranches(
  tx: Tx,
  passwordHash: string,
  alwaysOpen: boolean,
  now: Date,
): Promise<HistoryBranch[]> {
  const restaurantId = RESTAURANT_ID;
  const createUser = (u: SeedUser, branchIds: string[]) =>
    tx.user.create({
      data: {
        id: userId(u),
        ...u,
        restaurantId,
        passwordHash,
        branches: { create: branchIds.map((branchId) => ({ branchId })) },
      },
    });

  const result: HistoryBranch[] = [];
  for (const [i, b] of BRANCHES.entries()) {
    const id = branchIdOf(b.slug);
    await tx.branch.create({
      data: {
        id,
        restaurantId,
        name: b.name,
        slug: b.slug,
        address: b.address,
        phone: b.phone,
        // El panel las ordena por antigüedad: la primera es la sucursal por defecto.
        createdAt: new Date(now.getTime() + i),
        ...(alwaysOpen
          ? {}
          : {
              openingHours: {
                create: b.hours.flatMap((h) =>
                  h.days.map((dayOfWeek) => ({
                    dayOfWeek,
                    opensAt: fromTime(h.opensAt),
                    closesAt: fromTime(h.closesAt),
                  })),
                ),
              },
              closures: {
                create: b.closures.map((c) => ({
                  date: new Date(`${now.getFullYear()}-${c.date}T00:00:00Z`),
                  reason: c.reason,
                })),
              },
            }),
      },
    });
    for (const u of [...b.staff, ...b.waiters]) await createUser(u, [id]);

    await tx.diningArea.createMany({
      data: b.areas.map((a, sortOrder) => ({
        id: demoId('area', b.slug, a.name),
        branchId: id,
        name: a.name,
        width: a.width,
        height: a.height,
        sortOrder,
      })),
    });
    const tables = b.areas.flatMap((a) =>
      a.tables.map(({ waiter, ...t }) => ({
        ...t,
        id: demoId('table', b.slug, t.label),
        branchId: id,
        areaId: demoId('area', b.slug, a.name),
        qrToken: demoQrToken(b.slug, t.label),
        assignedWaiterId: userId(b.waiters[waiter]!),
      })),
    );
    await tx.table.createMany({ data: tables });

    await tx.branchProductAvailability.createMany({
      data: [
        ...b.unavailable.map((key) => ({ key, isAvailable: false })),
        ...b.available.map((key) => ({ key, isAvailable: true })),
      ].map(({ key, isAvailable }) => ({ branchId: id, productId: productId(key), isAvailable })),
    });

    result.push({
      id,
      data: b,
      menu: await loadMenu(tx, restaurantId, id),
      cashierId: userId(b.staff.find((u) => u.role === 'CASHIER')!),
      cookId: userId(b.staff.find((u) => u.role === 'COOK')!),
      tables: tables.map((t) => ({
        id: t.id,
        capacity: t.capacity,
        waiterId: t.assignedWaiterId,
      })),
    });
  }
  await createUser(
    ADMIN,
    result.map((b) => b.id),
  );
  return result;
}
