import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { type AccessTokenPayload, type Role } from '@gastro/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  http: ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  setupApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService), http: request(app.getHttpServer()) };
}

/** Borra un restaurante de prueba y todo lo que cuelga de él. */
export async function wipeRestaurant(prisma: PrismaService, slug: string): Promise<void> {
  const r = await prisma.restaurant.findUnique({ where: { slug } });
  if (!r) return;
  const branchWhere = { branch: { restaurantId: r.id } };
  await prisma.$transaction([
    prisma.order.deleteMany({ where: branchWhere }),
    prisma.orderCounter.deleteMany({ where: branchWhere }),
    prisma.branchProductAvailability.deleteMany({ where: branchWhere }),
    prisma.tableSession.deleteMany({ where: { table: branchWhere } }),
    prisma.table.deleteMany({ where: branchWhere }),
    prisma.diningArea.deleteMany({ where: branchWhere }),
    prisma.product.deleteMany({ where: { restaurantId: r.id } }),
    prisma.modifierGroup.deleteMany({ where: { restaurantId: r.id } }),
    prisma.category.deleteMany({ where: { restaurantId: r.id } }),
    prisma.user.deleteMany({ where: { restaurantId: r.id } }),
    prisma.branch.deleteMany({ where: { restaurantId: r.id } }),
    prisma.restaurant.delete({ where: { id: r.id } }),
  ]);
}

export interface Seeded {
  restaurantId: string;
  branchId: string;
  areaId: string;
  /** Header Authorization por rol. */
  as: Record<Role, { Authorization: string }>;
}

/** Restaurante mínimo con una sucursal, un salón y un usuario por rol. */
export async function seedRestaurant(ctx: TestContext, slug: string): Promise<Seeded> {
  await wipeRestaurant(ctx.prisma, slug);
  const restaurant = await ctx.prisma.restaurant.create({ data: { name: `R ${slug}`, slug } });
  const branch = await ctx.prisma.branch.create({
    data: { restaurantId: restaurant.id, name: 'Centro', slug: 'centro' },
  });
  const area = await ctx.prisma.diningArea.create({
    data: { branchId: branch.id, name: 'Salón' },
  });
  const jwt = ctx.app.get(JwtService);
  const roles: Role[] = ['ADMIN', 'WAITER', 'CASHIER', 'COOK'];
  const as = {} as Seeded['as'];
  for (const role of roles) {
    const user = await ctx.prisma.user.create({
      data: {
        restaurantId: restaurant.id,
        email: `${role.toLowerCase()}@${slug}.test`,
        fullName: role,
        role,
        passwordHash: 'x',
        branches: { create: { branchId: branch.id } },
      },
    });
    const payload: AccessTokenPayload = { sub: user.id, role, restaurantId: restaurant.id };
    as[role] = { Authorization: `Bearer ${await jwt.signAsync(payload)}` };
  }
  return { restaurantId: restaurant.id, branchId: branch.id, areaId: area.id, as };
}

/** Header Authorization para un usuario creado a mano en un test. */
export async function authFor(
  ctx: TestContext,
  user: { id: string; role: Role; restaurantId: string },
): Promise<{ Authorization: string }> {
  const payload: AccessTokenPayload = {
    sub: user.id,
    role: user.role,
    restaurantId: user.restaurantId,
  };
  return { Authorization: `Bearer ${await ctx.app.get(JwtService).signAsync(payload)}` };
}
