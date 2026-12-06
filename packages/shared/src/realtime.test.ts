import { describe, expect, it } from 'vitest';
import {
  joinRoomSchema,
  kitchenStatusSchema,
  PICKUP_CODE_ALPHABET,
  pickupInputSchema,
  rooms,
} from './index';

const UUID = '7c1e4f1a-4c36-4c1f-9e8f-1a2b3c4d5e6f';

describe('rooms', () => {
  it('arma los nombres de SPEC §10', () => {
    expect(rooms.kitchen('b1')).toBe('branch:b1:kitchen');
    expect(rooms.staff('b1')).toBe('branch:b1:staff');
    expect(rooms.pickup('b1')).toBe('branch:b1:pickup');
    expect(rooms.order('t1')).toBe('order:t1');
  });
});

describe('joinRoomSchema', () => {
  it('acepta solo rooms públicas con un id válido', () => {
    expect(joinRoomSchema.safeParse({ room: 'pickup', branchId: UUID }).success).toBe(true);
    expect(joinRoomSchema.safeParse({ room: 'order', trackingToken: UUID }).success).toBe(true);
    expect(joinRoomSchema.safeParse({ room: 'kitchen', branchId: UUID }).success).toBe(false);
    expect(joinRoomSchema.safeParse({ room: 'order', trackingToken: 'x' }).success).toBe(false);
  });
});

describe('pickupInputSchema', () => {
  it('normaliza el código a mayúsculas y convierte el número', () => {
    expect(pickupInputSchema.parse({ orderNumber: '46', pickupCode: ' k7pm ' })).toEqual({
      orderNumber: 46,
      pickupCode: 'K7PM',
    });
  });

  it('rechaza caracteres ambiguos y largos incorrectos', () => {
    for (const pickupCode of ['K7P0', 'K7PI', 'K7P', 'K7PMM', 'K-PM']) {
      expect(pickupInputSchema.safeParse({ orderNumber: 1, pickupCode }).success).toBe(false);
    }
  });

  it('usa el mismo alfabeto que el generador', () => {
    const code = PICKUP_CODE_ALPHABET.slice(0, 4);
    expect(pickupInputSchema.safeParse({ orderNumber: 1, pickupCode: code }).success).toBe(true);
    const last = PICKUP_CODE_ALPHABET.slice(-4);
    expect(pickupInputSchema.safeParse({ orderNumber: 1, pickupCode: last }).success).toBe(true);
  });

  it('rechaza números no positivos', () => {
    expect(pickupInputSchema.safeParse({ orderNumber: 0, pickupCode: 'ABCD' }).success).toBe(false);
    expect(pickupInputSchema.safeParse({ orderNumber: '', pickupCode: 'ABCD' }).success).toBe(
      false,
    );
  });
});

describe('kitchenStatusSchema', () => {
  it('solo admite PREPARING y READY', () => {
    expect(kitchenStatusSchema.safeParse({ status: 'PREPARING' }).success).toBe(true);
    expect(kitchenStatusSchema.safeParse({ status: 'READY' }).success).toBe(true);
    expect(kitchenStatusSchema.safeParse({ status: 'DELIVERED' }).success).toBe(false);
  });
});
