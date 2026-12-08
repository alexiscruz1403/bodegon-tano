import { type UserView } from '@gastro/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Seeded,
  type TestContext,
  createTestApp,
  seedRestaurant,
  wipeRestaurant,
} from './fixtures';

const SLUG = 'e2e-users';

describe('usuarios (e2e)', () => {
  let ctx: TestContext;
  let s: Seeded;
  let otherBranchId: string;

  const api = (path: string) => `/api/v1${path}`;

  beforeAll(async () => {
    ctx = await createTestApp();
    s = await seedRestaurant(ctx, SLUG);
    otherBranchId = (
      await ctx.prisma.branch.create({
        data: { restaurantId: s.restaurantId, name: 'Sur', slug: 'sur' },
      })
    ).id;
  });

  afterAll(async () => {
    await wipeRestaurant(ctx.prisma, SLUG);
    await ctx.app.close();
  });

  it('solo administración gestiona usuarios', async () => {
    await ctx.http.get(api('/users')).set(s.as.CASHIER).expect(403);
  });

  it('crea, filtra, edita sucursales, desactiva y restablece la contraseña', async () => {
    const created = await ctx.http
      .post(api('/users'))
      .set(s.as.ADMIN)
      .send({
        email: `Nuevo@${SLUG}.test`,
        fullName: 'Nuevo Mozo',
        role: 'WAITER',
        password: 'una-clave-larga',
        branchIds: [s.branchId, otherBranchId],
      })
      .expect(201);
    const user = created.body as UserView;
    expect(user).toMatchObject({ email: `nuevo@${SLUG}.test`, role: 'WAITER', isActive: true });
    expect(user.branches.map((b) => b.name)).toEqual(['Centro', 'Sur']);

    await ctx.http
      .post(api('/users'))
      .set(s.as.ADMIN)
      .send({
        email: `nuevo@${SLUG}.test`,
        fullName: 'Duplicado',
        role: 'COOK',
        password: 'una-clave-larga',
        branchIds: [s.branchId],
      })
      .expect(409);

    const inSur = await ctx.http
      .get(api(`/users?branchId=${otherBranchId}`))
      .set(s.as.ADMIN)
      .expect(200);
    expect(inSur.body.map((u: UserView) => u.id)).toEqual([user.id]);
    const waiters = await ctx.http.get(api('/users?role=WAITER&q=nuevo')).set(s.as.ADMIN);
    expect(waiters.body).toHaveLength(1);

    const moved = await ctx.http
      .patch(api(`/users/${user.id}`))
      .set(s.as.ADMIN)
      .send({ branchIds: [otherBranchId] })
      .expect(200);
    expect(moved.body.branches.map((b: { name: string }) => b.name)).toEqual(['Sur']);

    await ctx.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: `hash-${user.id}`,
        expiresAt: new Date(Date.now() + 1e7),
      },
    });
    const off = await ctx.http
      .patch(api(`/users/${user.id}`))
      .set(s.as.ADMIN)
      .send({ isActive: false })
      .expect(200);
    expect(off.body.isActive).toBe(false);
    const token = await ctx.prisma.refreshToken.findFirstOrThrow({ where: { userId: user.id } });
    expect(token.revokedAt).not.toBeNull();

    const reset = await ctx.http
      .post(api(`/users/${user.id}/reset-password`))
      .set(s.as.ADMIN)
      .expect(200);
    expect(reset.body.temporaryPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  });

  it('no deja asignar sucursales ajenas ni desactivarse a uno mismo', async () => {
    const me = await ctx.prisma.user.findFirstOrThrow({
      where: { restaurantId: s.restaurantId, role: 'ADMIN' },
    });
    await ctx.http
      .patch(api(`/users/${me.id}`))
      .set(s.as.ADMIN)
      .send({ isActive: false })
      .expect(400);
    await ctx.http
      .patch(api(`/users/${me.id}`))
      .set(s.as.ADMIN)
      .send({ role: 'CASHIER' })
      .expect(400);
    await ctx.http
      .post(api('/users'))
      .set(s.as.ADMIN)
      .send({
        email: `x@${SLUG}.test`,
        fullName: 'X Y',
        role: 'COOK',
        password: 'una-clave-larga',
        branchIds: ['6f1c2a51-6a39-4d5c-9d0b-3c6a9b1b2c3d'],
      })
      .expect(400);
  });
});
