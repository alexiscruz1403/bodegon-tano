import {
  type KitchenOrder,
  type OrderDetail,
  type OrderStatus,
  type TableSessionDetail,
} from '@gastro/shared';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_KEY } from '../session';
import { applyToDetail, applyToKitchen, applyToSession } from './overlay';
import { type Change, type OutboxEntry, outbox } from './store';
import { STALE_MS, syncOutbox } from './sync';

const entries = () => JSON.parse(localStorage.getItem('gastro-outbox') ?? '[]') as OutboxEntry[];
const add = (change: Change, orderId = 'o1') =>
  outbox.add({ userId: 'u1', orderId, orderNumber: 7, change });
const status = (s: OrderStatus): Change => ({ kind: 'status', status: s, via: 'kitchen' });
const cash: Change = { kind: 'payment', method: 'CASH', total: '1000.00' };

const detail = (over: Partial<OrderDetail> = {}) =>
  ({
    id: 'o1',
    status: 'CONFIRMED',
    total: '1000.00',
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    paidAt: null,
    preparingAt: null,
    readyAt: null,
    deliveredAt: null,
    items: [
      { id: 'i1', status: 'PENDING' },
      { id: 'i2', status: 'PENDING' },
    ],
    ...over,
  }) as OrderDetail;

beforeEach(() => localStorage.clear());

describe('overlay', () => {
  it('muestra el estado, la hora y el cobro pendientes', () => {
    add(status('PREPARING'));
    add(cash);
    const o = applyToDetail(detail(), entries());
    expect(o).toMatchObject({ status: 'PREPARING', paymentStatus: 'PAID', paymentMethod: 'CASH' });
    expect(o.preparingAt).toBe(new Date(entries()[0]!.createdAt).toISOString());
  });

  it('ignora lo que ya no corresponde', () => {
    add(status('PREPARING'));
    add(cash);
    expect(applyToDetail(detail({ status: 'CANCELLED' }), entries())).toMatchObject({
      status: 'CANCELLED',
      paymentStatus: 'UNPAID',
    });
    expect(applyToDetail(detail({ status: 'READY' }), entries()).status).toBe('READY');
  });

  it('en cocina, con todos los ítems listos el ticket sale del tablero', () => {
    const board = [detail(), detail({ id: 'o2' })] as unknown as KitchenOrder[];
    add({ kind: 'item', itemId: 'i1', status: 'READY' });
    expect(applyToKitchen(board, entries())[0]!.status).toBe('PREPARING');
    add({ kind: 'item', itemId: 'i2', status: 'READY' });
    expect(applyToKitchen(board, entries()).map((o) => o.id)).toEqual(['o2']);
  });

  it('recalcula lo que falta cobrar de la mesa', () => {
    const session = {
      orders: [detail(), detail({ id: 'o2', total: '500.50' })],
      unpaidTotal: '1500.50',
    } as unknown as TableSessionDetail;
    add(cash);
    expect(Number(applyToSession(session, entries())!.unpaidTotal)).toBe(500.5);
  });
});

describe('syncOutbox', () => {
  let server: OrderDetail;
  let requests: { method: string; path: string; body: Record<string, unknown> | null }[];
  let respond: (path: string, method: string) => Response | null;
  let qc: QueryClient;
  const reply = (code: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status: code,
      headers: { 'Content-Type': 'application/json' },
    });
  const sync = async () => {
    const sent = vi.fn();
    await syncOutbox(qc, 'u1', sent);
    return sent.mock.calls[0]?.[0] ?? 0;
  };
  const writes = () => requests.filter((r) => r.method !== 'GET');

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    server = detail();
    requests = [];
    respond = () => null;
    qc = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    qc.setQueryData(SESSION_KEY, { id: 'u1' });
    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
      const path = url.replace('/api/v1', '');
      const method = init.method ?? 'GET';
      requests.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : null });
      return Promise.resolve(respond(path, method) ?? reply(200, server));
    });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('envía en orden, con la hora real, y vacía la cola', async () => {
    add(status('PREPARING'));
    vi.advanceTimersByTime(60_000);
    add(status('READY'));
    vi.advanceTimersByTime(30_000);
    expect(await sync()).toBe(2);
    expect(writes().map((r) => r.body)).toEqual([
      { status: 'PREPARING', agoSeconds: 90 },
      { status: 'READY', agoSeconds: 30 },
    ]);
    expect(entries()).toEqual([]);
  });

  it('un rechazo por algo ya hecho se da por bueno', async () => {
    add(status('PREPARING'));
    server = detail({ status: 'READY' });
    respond = (_p, m) => (m === 'PATCH' ? reply(409, { message: 'No se puede.' }) : null);
    expect(await sync()).toBe(1);
    expect(entries()).toEqual([]);
  });

  it('un rechazo real frena ese pedido y sigue con los demás', async () => {
    add(status('PREPARING'));
    add(status('READY'));
    add(status('PREPARING'), 'o2');
    server = detail({ status: 'CANCELLED' });
    respond = (p, m) =>
      m === 'PATCH' && p.includes('o1') ? reply(409, { message: 'No se puede.' }) : null;
    expect(await sync()).toBe(1);
    expect(entries().map((e) => e.review)).toEqual([
      'El pedido se canceló.',
      'El pedido se canceló.',
    ]);
    expect(writes()).toHaveLength(2);
  });

  it('más de 30 minutos: espera a la persona', async () => {
    add(status('PREPARING'));
    vi.advanceTimersByTime(STALE_MS + 1000);
    expect(await sync()).toBe(0);
    expect(requests).toEqual([]);
    expect(entries()[0]!.review).toBeTruthy();

    outbox.confirm('u1', 'o1');
    expect(await sync()).toBe(1);
  });

  it('no cobra dos veces ni pisa otro medio de pago', async () => {
    add(cash);
    server = detail({ paymentStatus: 'PAID', paymentMethod: 'CASH' });
    expect(await sync()).toBe(1);
    add(cash);
    server = detail({ paymentStatus: 'PAID', paymentMethod: 'TRANSFER' });
    expect(await sync()).toBe(0);
    expect(entries()[0]!.review).toContain('otro medio');
    expect(writes()).toEqual([]);
  });

  it('si el total cambió pregunta, y "Enviar igual" cobra el total mostrado', async () => {
    add(cash);
    server = detail({ total: '1200.00' });
    expect(await sync()).toBe(0);
    expect(writes()).toEqual([]);
    outbox.confirm('u1', 'o1');
    expect(await sync()).toBe(1);
    expect(writes()).toHaveLength(1);
  });

  it('si se corta a la mitad conserva lo que falta', async () => {
    add(status('PREPARING'));
    add(status('READY'));
    let n = 0;
    respond = (_p, m) => (m === 'PATCH' && ++n === 2 ? new Response('', { status: 502 }) : null);
    expect(await sync()).toBe(1);
    expect(entries()).toMatchObject([{ change: { status: 'READY' }, review: null }]);
  });

  it('con la sesión de otra persona no envía nada', async () => {
    add(status('PREPARING'));
    qc.setQueryData(SESSION_KEY, { id: 'u2' });
    expect(await sync()).toBe(0);
    expect(requests).toEqual([]);
    expect(entries()).toHaveLength(1);
  });
});
