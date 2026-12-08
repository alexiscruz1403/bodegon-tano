import { describe, expect, it } from 'vitest';
import { layoutInputSchema, snapToGrid } from './floor';
import {
  type TableOwnership,
  canAssignWaiter,
  canOperateTable,
  canTransferTo,
  closeBlockers,
} from './floor-policies';

const me = { id: 'w1', role: 'WAITER' as const };
const free: TableOwnership = { status: 'AVAILABLE', assignedWaiterId: null, sessionWaiterId: null };
const mine: TableOwnership = { status: 'OCCUPIED', assignedWaiterId: 'w1', sessionWaiterId: 'w1' };
const other: TableOwnership = { status: 'OCCUPIED', assignedWaiterId: 'w2', sessionWaiterId: 'w2' };

describe('operar mesas', () => {
  it('caja y administración operan cualquier mesa', () => {
    expect(canOperateTable({ id: 'c', role: 'CASHIER' }, other)).toBe(true);
    expect(canOperateTable({ id: 'a', role: 'ADMIN' }, other)).toBe(true);
  });

  it('el mozo opera sus mesas y las libres sin dueño, no las de otro', () => {
    expect(canOperateTable(me, mine)).toBe(true);
    expect(canOperateTable(me, free)).toBe(true);
    expect(canOperateTable(me, other)).toBe(false);
  });

  it('alcanza con atender la sesión aunque la mesa esté asignada a otro', () => {
    expect(canOperateTable(me, { ...other, sessionWaiterId: 'w1' })).toBe(true);
  });

  it('cocina no opera el salón', () => {
    expect(canOperateTable({ id: 'k', role: 'COOK' }, free)).toBe(false);
  });
});

describe('asignar mozo', () => {
  it('el mozo solo se toma a sí mismo una mesa sin dueño', () => {
    expect(canAssignWaiter(me, free, 'w1')).toBe(true);
    expect(canAssignWaiter(me, free, 'w2')).toBe(false);
    expect(canAssignWaiter(me, other, 'w1')).toBe(false);
  });

  it('caja asigna a cualquiera', () => {
    expect(canAssignWaiter({ id: 'c', role: 'CASHIER' }, other, 'w1')).toBe(true);
  });
});

describe('cerrar y transferir', () => {
  it('bloquean el cierre los pedidos que no se entregaron ni cancelaron', () => {
    const blockers = closeBlockers([
      { id: '1', status: 'DELIVERED' as const },
      { id: '2', status: 'CANCELLED' as const },
      { id: '3', status: 'READY' as const },
    ]);
    expect(blockers.map((o) => o.id)).toEqual(['3']);
  });

  it('solo se transfiere a una mesa libre', () => {
    expect(canTransferTo({ status: 'AVAILABLE' })).toBe(true);
    expect(canTransferTo({ status: 'OCCUPIED' })).toBe(false);
    expect(canTransferTo({ status: 'RESERVED' })).toBe(false);
  });
});

describe('plano', () => {
  const table = {
    label: '1',
    capacity: 4,
    shape: 'SQUARE' as const,
    posX: 0,
    posY: 0,
    width: 80,
    height: 80,
    rotation: 0 as const,
  };

  it('rechaza números de mesa repetidos', () => {
    const result = layoutInputSchema.safeParse({ tables: [table, { ...table }] });
    expect(result.success).toBe(false);
  });

  it('rechaza mesas demasiado chicas', () => {
    expect(layoutInputSchema.safeParse({ tables: [{ ...table, width: 20 }] }).success).toBe(false);
  });

  it('ubica valores en la grilla de 10 px', () => {
    expect(snapToGrid(44)).toBe(40);
    expect(snapToGrid(45)).toBe(50);
  });
});
