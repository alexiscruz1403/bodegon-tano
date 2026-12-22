/**
 * Seed de demo: restaurante "Bodegón Tano" con dos sucursales. Palermo (sin horarios cargados:
 * siempre abierta, para que la demo funcione a cualquier hora) y Belgrano (con horarios, un cierre
 * y disponibilidad propia). Un usuario por rol, carta con variantes y adicionales, y mesas con QR.
 * Es idempotente: borra los datos del restaurante demo y los vuelve a crear.
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient, type UserRole } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const RESTAURANT_SLUG = 'bodegon-tano';
const DEMO_DOMAIN = 'bodegontano.demo';

const USERS: { email: string; fullName: string; role: UserRole }[] = [
  { email: `admin@${DEMO_DOMAIN}`, fullName: 'Martina Ruiz', role: 'ADMIN' },
  { email: `caja@${DEMO_DOMAIN}`, fullName: 'Sofía Ibarra', role: 'CASHIER' },
  { email: `mozo@${DEMO_DOMAIN}`, fullName: 'Diego Paz', role: 'WAITER' },
  { email: `cocina@${DEMO_DOMAIN}`, fullName: 'Raúl Gómez', role: 'COOK' },
];

/** Personal que trabaja solo en Belgrano. */
const BELGRANO_USERS: { email: string; fullName: string; role: UserRole }[] = [
  { email: `mozo.belgrano@${DEMO_DOMAIN}`, fullName: 'Lucía Fernández', role: 'WAITER' },
];

/** Mediodía y noche de martes a domingo; viernes y sábado la noche cruza la medianoche. */
const BELGRANO_HOURS: { dayOfWeek: number; opensAt: string; closesAt: string }[] = [
  ...[2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({ dayOfWeek, opensAt: '12:00', closesAt: '15:30' })),
  ...[2, 3, 4, 0].map((dayOfWeek) => ({ dayOfWeek, opensAt: '20:00', closesAt: '23:30' })),
  ...[5, 6].map((dayOfWeek) => ({ dayOfWeek, opensAt: '20:00', closesAt: '01:30' })),
];

const time = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00Z`);

const CATEGORIES = [
  { key: 'empanadas', name: 'Empanadas' },
  { key: 'pizzas', name: 'Pizzas' },
  { key: 'minutas', name: 'Minutas' },
  { key: 'postres', name: 'Postres' },
  { key: 'bebidas', name: 'Bebidas' },
] as const;
type CategoryKey = (typeof CATEGORIES)[number]['key'];

const GROUPS = [
  {
    key: 'guarnicion',
    name: 'Guarnición',
    min: 1,
    max: 1,
    options: [
      ['Papas fritas', 0],
      ['Puré', 0],
      ['Ensalada mixta', 0],
    ],
  },
  {
    key: 'extras',
    name: 'Extras',
    min: 0,
    max: 3,
    options: [
      ['Huevo frito', 1200],
      ['Extra muzzarella', 1500],
      ['Papas provenzal', 900],
    ],
  },
  {
    key: 'coccion',
    name: 'Cocción',
    min: 1,
    max: 1,
    options: [
      ['Frita', 0],
      ['Al horno', 0],
    ],
  },
  {
    key: 'acompanamiento',
    name: 'Acompañamiento',
    min: 1,
    max: 1,
    options: [
      ['Dulce de leche', 0],
      ['Crema', 0],
      ['Mixto', 600],
    ],
  },
] as const;
type GroupKey = (typeof GROUPS)[number]['key'];

interface SeedProduct {
  category: CategoryKey;
  name: string;
  description?: string;
  price: number;
  prep: number;
  groups?: GroupKey[];
  variants?: [name: string, price: number, isDefault?: boolean][];
  unavailable?: boolean;
}

// imageUrl queda vacío: las imágenes se suben a R2 desde el panel (etapa 1).
const PRODUCTS: SeedProduct[] = [
  {
    category: 'empanadas',
    name: 'Empanada de carne cortada a cuchillo',
    description: 'Comino, huevo y verdeo.',
    price: 1900,
    prep: 12,
    groups: ['coccion'],
  },
  {
    category: 'empanadas',
    name: 'Empanada de humita',
    description: 'Choclo cremoso, zapallo y queso.',
    price: 1800,
    prep: 12,
    groups: ['coccion'],
  },
  {
    category: 'empanadas',
    name: 'Empanada de jamón y queso',
    price: 1800,
    prep: 12,
    groups: ['coccion'],
  },
  {
    category: 'pizzas',
    name: 'Muzzarella',
    description: 'Salsa de tomate, muzzarella y aceitunas.',
    price: 7200,
    prep: 18,
    variants: [
      ['Chica', 7200],
      ['Grande', 9800, true],
    ],
  },
  {
    category: 'pizzas',
    name: 'Fugazzeta rellena',
    description: 'Doble masa, cebolla y muzzarella.',
    price: 13500,
    prep: 22,
  },
  {
    category: 'minutas',
    name: 'Milanesa napolitana',
    description: 'Ternera, jamón, salsa y muzzarella gratinada.',
    price: 14200,
    prep: 20,
    groups: ['guarnicion', 'extras'],
  },
  {
    category: 'minutas',
    name: 'Tortilla de papas',
    description: 'Babé o cocida.',
    price: 8900,
    prep: 15,
    unavailable: true,
  },
  {
    category: 'minutas',
    name: 'Bife de chorizo',
    description: '350 g, a la parrilla.',
    price: 18900,
    prep: 25,
    groups: ['guarnicion'],
  },
  {
    category: 'postres',
    name: 'Flan casero',
    description: 'Con dulce de leche o crema.',
    price: 4800,
    prep: 3,
    groups: ['acompanamiento'],
  },
  { category: 'postres', name: 'Panqueque con dulce de leche', price: 5200, prep: 6 },
  { category: 'bebidas', name: 'Agua con gas 500 ml', price: 2200, prep: 1 },
  {
    category: 'bebidas',
    name: 'Vino de la casa',
    description: 'Malbec. Copa o botella.',
    price: 3500,
    prep: 1,
    variants: [
      ['Copa', 3500, true],
      ['Botella', 14000],
    ],
  },
];

const TABLES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];

/** Terraza con mesas redondas y una larga para grupos. */
const TERRACE_TABLES = [
  { label: '20', shape: 'ROUND', capacity: 2, width: 70, height: 70, posX: 60, posY: 60 },
  { label: '21', shape: 'ROUND', capacity: 2, width: 70, height: 70, posX: 200, posY: 60 },
  { label: '22', shape: 'ROUND', capacity: 2, width: 70, height: 70, posX: 340, posY: 60 },
  { label: '23', shape: 'RECTANGLE', capacity: 6, width: 140, height: 80, posX: 60, posY: 240 },
  { label: '24', shape: 'RECTANGLE', capacity: 6, width: 140, height: 80, posX: 280, posY: 240 },
] as const;

function qrToken(): string {
  return randomBytes(12).toString('base64url'); // 16 caracteres
}

async function wipeDemoRestaurant(): Promise<void> {
  const existing = await prisma.restaurant.findUnique({ where: { slug: RESTAURANT_SLUG } });
  if (!existing) return;
  const restaurantId = existing.id;
  const branchIds = (
    await prisma.branch.findMany({ where: { restaurantId }, select: { id: true } })
  ).map((b) => b.id);

  await prisma.$transaction([
    prisma.order.deleteMany({ where: { branchId: { in: branchIds } } }),
    prisma.orderCounter.deleteMany({ where: { branchId: { in: branchIds } } }),
    prisma.tableSession.deleteMany({ where: { table: { branchId: { in: branchIds } } } }),
    prisma.table.deleteMany({ where: { branchId: { in: branchIds } } }),
    prisma.diningArea.deleteMany({ where: { branchId: { in: branchIds } } }),
    prisma.branchProductAvailability.deleteMany({ where: { branchId: { in: branchIds } } }),
    prisma.product.deleteMany({ where: { restaurantId } }),
    prisma.modifierGroup.deleteMany({ where: { restaurantId } }),
    prisma.category.deleteMany({ where: { restaurantId } }),
    prisma.user.deleteMany({ where: { restaurantId } }),
    prisma.branch.deleteMany({ where: { restaurantId } }),
    prisma.restaurant.delete({ where: { id: restaurantId } }),
  ]);
}

async function main(): Promise<void> {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 10) {
    throw new Error('Definí SEED_DEMO_PASSWORD (10+ caracteres) en apps/api/.env');
  }

  await wipeDemoRestaurant();

  const restaurant = await prisma.restaurant.create({
    data: {
      name: 'Bodegón Tano',
      slug: RESTAURANT_SLUG,
      phone: '+54 11 4000-0000',
      email: `hola@${DEMO_DOMAIN}`,
    },
  });

  const branch = await prisma.branch.create({
    data: {
      restaurantId: restaurant.id,
      name: 'Palermo',
      slug: 'palermo',
      address: 'Av. Ejemplo 1234, Palermo, CABA',
      phone: '+54 11 4000-0001',
    },
  });

  const belgrano = await prisma.branch.create({
    data: {
      restaurantId: restaurant.id,
      name: 'Belgrano',
      slug: 'belgrano',
      address: 'Av. Cabildo 2000, Belgrano, CABA',
      phone: '+54 11 4000-0002',
      openingHours: {
        create: BELGRANO_HOURS.map((h) => ({
          dayOfWeek: h.dayOfWeek,
          opensAt: time(h.opensAt),
          closesAt: time(h.closesAt),
        })),
      },
      closures: {
        create: {
          date: new Date(`${new Date().getFullYear()}-12-25T00:00:00Z`),
          reason: 'Navidad',
        },
      },
    },
  });

  const passwordHash = await argon2.hash(password);
  for (const u of USERS) {
    // Administración trabaja en las dos sucursales; el resto, en Palermo.
    const branchIds = u.role === 'ADMIN' ? [branch.id, belgrano.id] : [branch.id];
    await prisma.user.create({
      data: {
        ...u,
        restaurantId: restaurant.id,
        passwordHash,
        branches: { create: branchIds.map((branchId) => ({ branchId })) },
      },
    });
  }
  for (const u of BELGRANO_USERS) {
    await prisma.user.create({
      data: {
        ...u,
        restaurantId: restaurant.id,
        passwordHash,
        branches: { create: { branchId: belgrano.id } },
      },
    });
  }

  const categoryIds = {} as Record<CategoryKey, string>;
  for (const [i, c] of CATEGORIES.entries()) {
    const created = await prisma.category.create({
      data: { restaurantId: restaurant.id, name: c.name, sortOrder: i },
    });
    categoryIds[c.key] = created.id;
  }

  const groupIds = {} as Record<GroupKey, string>;
  for (const g of GROUPS) {
    const created = await prisma.modifierGroup.create({
      data: {
        restaurantId: restaurant.id,
        name: g.name,
        minSelect: g.min,
        maxSelect: g.max,
        options: {
          create: g.options.map(([name, delta], sortOrder) => ({
            name,
            priceDelta: delta,
            sortOrder,
          })),
        },
      },
    });
    groupIds[g.key] = created.id;
  }

  for (const [i, p] of PRODUCTS.entries()) {
    await prisma.product.create({
      data: {
        restaurantId: restaurant.id,
        categoryId: categoryIds[p.category],
        name: p.name,
        description: p.description,
        basePrice: p.price,
        prepTimeMinutes: p.prep,
        sortOrder: i,
        isAvailable: !p.unavailable,
        variants: p.variants && {
          create: p.variants.map(([name, price, isDefault], sortOrder) => ({
            name,
            price,
            isDefault: isDefault ?? false,
            sortOrder,
          })),
        },
        modifierGroups: p.groups && {
          create: p.groups.map((key, sortOrder) => ({ groupId: groupIds[key], sortOrder })),
        },
      },
    });
  }

  const area = await prisma.diningArea.create({
    data: { branchId: branch.id, name: 'Salón principal' },
  });
  await prisma.table.createMany({
    data: TABLES.map((label, i) => ({
      branchId: branch.id,
      areaId: area.id,
      label,
      capacity: i % 3 === 0 ? 2 : 4,
      posX: 40 + (i % 4) * 140,
      posY: 40 + Math.floor(i / 4) * 140,
      qrToken: qrToken(),
    })),
  });

  // Las primeras mesas del salón principal son del mozo demo (vista "Mis mesas").
  const waiter = await prisma.user.findFirstOrThrow({
    where: { restaurantId: restaurant.id, role: 'WAITER' },
  });
  await prisma.table.updateMany({
    where: { branchId: branch.id, label: { in: ['1', '2', '3', '5', '6'] } },
    data: { assignedWaiterId: waiter.id },
  });

  const terrace = await prisma.diningArea.create({
    data: { branchId: branch.id, name: 'Terraza', sortOrder: 1, width: 800, height: 500 },
  });
  await prisma.table.createMany({
    data: TERRACE_TABLES.map((t) => ({
      branchId: branch.id,
      areaId: terrace.id,
      ...t,
      qrToken: qrToken(),
    })),
  });

  // Belgrano: un salón chico y un plato que ahí no se hace.
  const belgranoArea = await prisma.diningArea.create({
    data: { branchId: belgrano.id, name: 'Salón', width: 800, height: 500 },
  });
  await prisma.table.createMany({
    data: ['1', '2', '3', '4', '5', '6'].map((label, i) => ({
      branchId: belgrano.id,
      areaId: belgranoArea.id,
      label,
      capacity: 4,
      posX: 60 + (i % 3) * 160,
      posY: 60 + Math.floor(i / 3) * 180,
      qrToken: qrToken(),
    })),
  });
  const notInBelgrano = await prisma.product.findFirst({
    where: { restaurantId: restaurant.id, isAvailable: true },
    orderBy: [{ category: { sortOrder: 'desc' } }, { sortOrder: 'desc' }],
  });
  if (notInBelgrano) {
    await prisma.branchProductAvailability.create({
      data: { branchId: belgrano.id, productId: notInBelgrano.id, isAvailable: false },
    });
  }

  console.log(
    `Seed listo: ${restaurant.name} / ${branch.name} y ${belgrano.name}, ` +
      `${USERS.length + BELGRANO_USERS.length} usuarios, ${PRODUCTS.length} productos, ` +
      `${TABLES.length + TERRACE_TABLES.length + 6} mesas.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
