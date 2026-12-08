import { type ExecutionContext, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { type BranchAccessService } from '../branch-access.service';
import { BranchAccessGuard } from './branch-access.guard';

const BRANCH = '6f1c2a51-6a39-4d5c-9d0b-3c6a9b1b2c3d';
const USER = { sub: 'u', role: 'WAITER', restaurantId: 'r' };

function context(req: unknown): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function guard(allowed: boolean, isPublic = false) {
  const assert = vi.fn(async () => {
    if (!allowed) throw new NotFoundException('Sucursal inexistente.');
  });
  const reflector = { getAllAndOverride: () => isPublic } as unknown as Reflector;
  return {
    assert,
    guard: new BranchAccessGuard(reflector, { assert } as unknown as BranchAccessService),
  };
}

describe('BranchAccessGuard', () => {
  it('deja pasar rutas sin sucursal', async () => {
    const { guard: g, assert } = guard(false);
    await expect(g.canActivate(context({ user: USER, params: {} }))).resolves.toBe(true);
    expect(assert).not.toHaveBeenCalled();
  });

  it('deja pasar rutas públicas aunque tengan sucursal', async () => {
    const { guard: g, assert } = guard(false, true);
    await expect(g.canActivate(context({ params: { branchId: BRANCH } }))).resolves.toBe(true);
    expect(assert).not.toHaveBeenCalled();
  });

  it('verifica la sucursal del usuario', async () => {
    const ok = guard(true);
    await expect(
      ok.guard.canActivate(context({ user: USER, params: { branchId: BRANCH } })),
    ).resolves.toBe(true);
    expect(ok.assert).toHaveBeenCalledWith(USER, BRANCH);

    const denied = guard(false);
    await expect(
      denied.guard.canActivate(context({ user: USER, params: { branchId: BRANCH } })),
    ).rejects.toThrow(NotFoundException);
  });

  it('deja que el pipe rechace un id mal formado', async () => {
    const { guard: g, assert } = guard(false);
    await expect(g.canActivate(context({ user: USER, params: { branchId: 'x' } }))).resolves.toBe(
      true,
    );
    expect(assert).not.toHaveBeenCalled();
  });
});
