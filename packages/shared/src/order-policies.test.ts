import { describe, expect, it } from 'vitest';
import {
  canChangeItemStatus,
  canRegisterPayment,
  nextOrderStatusFromItems,
} from './order-policies';

describe('cobro', () => {
  it('solo caja y admin cobran pedidos impagos y no cancelados', () => {
    const order = { status: 'DELIVERED', paymentStatus: 'UNPAID' } as const;
    expect(canRegisterPayment('CASHIER', order)).toBe(true);
    expect(canRegisterPayment('ADMIN', order)).toBe(true);
    expect(canRegisterPayment('WAITER', order)).toBe(false);
    expect(canRegisterPayment('CASHIER', { ...order, paymentStatus: 'PAID' })).toBe(false);
    expect(canRegisterPayment('CASHIER', { ...order, status: 'CANCELLED' })).toBe(false);
  });
});

describe('estado por ítem', () => {
  it('solo cocina, con el pedido en cocina', () => {
    expect(canChangeItemStatus('COOK', 'CONFIRMED')).toBe(true);
    expect(canChangeItemStatus('COOK', 'READY')).toBe(false);
    expect(canChangeItemStatus('CASHIER', 'PREPARING')).toBe(false);
  });

  it('empezar un ítem pone el pedido en preparación', () => {
    expect(
      nextOrderStatusFromItems('CONFIRMED', [{ status: 'PREPARING' }, { status: 'PENDING' }]),
    ).toBe('PREPARING');
    expect(nextOrderStatusFromItems('CONFIRMED', [{ status: 'PENDING' }])).toBeNull();
    expect(
      nextOrderStatusFromItems('PREPARING', [{ status: 'READY' }, { status: 'PENDING' }]),
    ).toBeNull();
  });

  it('todos listos lleva el pedido a listo', () => {
    expect(nextOrderStatusFromItems('PREPARING', [{ status: 'READY' }, { status: 'READY' }])).toBe(
      'READY',
    );
    expect(nextOrderStatusFromItems('CONFIRMED', [{ status: 'READY' }])).toBe('READY');
  });
});
