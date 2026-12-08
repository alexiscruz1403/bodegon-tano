import { describe, expect, it } from 'vitest';
import { type DashboardOrderRow, localHour, summarizeDay } from './dashboard.calc';

const TZ = 'America/Argentina/Buenos_Aires';
const at = (iso: string) => new Date(iso);

function order(partial: Partial<DashboardOrderRow>): DashboardOrderRow {
  return {
    status: 'DELIVERED',
    total: '1000.00',
    createdAt: at('2026-12-08T15:00:00Z'),
    preparingAt: null,
    readyAt: null,
    ...partial,
  };
}

describe('summarizeDay', () => {
  it('día sin pedidos: ceros y promedios null', () => {
    const s = summarizeDay('2026-12-08', TZ, [], []);
    expect(s).toMatchObject({
      ordersCount: 0,
      cancelledCount: 0,
      revenue: '0.00',
      avgTicket: null,
      avgPrepMinutes: null,
      topProducts: [],
    });
    expect(s.byHour).toHaveLength(24);
    expect(s.byStatus.PENDING).toBe(0);
  });

  it('excluye cancelados del total y del ticket promedio', () => {
    const s = summarizeDay(
      '2026-12-08',
      TZ,
      [
        order({ total: '1000.00' }),
        order({ total: '2500.50', status: 'PREPARING' }),
        order({ total: '9999.00', status: 'CANCELLED' }),
      ],
      [],
    );
    expect(s.ordersCount).toBe(2);
    expect(s.cancelledCount).toBe(1);
    expect(s.revenue).toBe('3500.50');
    expect(s.avgTicket).toBe('1750.25');
    expect(s.byStatus).toMatchObject({ DELIVERED: 1, PREPARING: 1, CANCELLED: 1 });
  });

  it('tiempo medio de preparación entre preparando y listo, redondeado a minutos', () => {
    const s = summarizeDay(
      '2026-12-08',
      TZ,
      [
        order({ preparingAt: at('2026-12-08T15:00:00Z'), readyAt: at('2026-12-08T15:10:00Z') }),
        order({ preparingAt: at('2026-12-08T16:00:00Z'), readyAt: at('2026-12-08T16:21:00Z') }),
        order({ preparingAt: at('2026-12-08T17:00:00Z'), readyAt: null }),
      ],
      [],
    );
    expect(s.avgPrepMinutes).toBe(16);
  });

  it('top 5 por cantidad, desempata por monto', () => {
    const s = summarizeDay(
      '2026-12-08',
      TZ,
      [],
      [
        { productName: 'Empanada', quantity: 6, subtotal: '6000.00' },
        { productName: 'Pizza', quantity: 2, subtotal: '14000.00' },
        { productName: 'Empanada', quantity: 6, subtotal: '6000.00' },
        { productName: 'Flan', quantity: 2, subtotal: '5000.00' },
        { productName: 'Agua', quantity: 1, subtotal: '1500.00' },
        { productName: 'Café', quantity: 1, subtotal: '1800.00' },
        { productName: 'Soda', quantity: 1, subtotal: '900.00' },
      ],
    );
    expect(s.topProducts.map((p) => p.productName)).toEqual([
      'Empanada',
      'Pizza',
      'Flan',
      'Café',
      'Agua',
    ]);
    expect(s.topProducts[0]).toEqual({
      productName: 'Empanada',
      quantity: 12,
      revenue: '12000.00',
    });
  });

  it('agrupa por hora local del restaurante', () => {
    const s = summarizeDay(
      '2026-12-08',
      TZ,
      [order({ createdAt: at('2026-12-08T23:30:00Z') })],
      [],
    );
    expect(s.byHour[20]).toBe(1);
  });
});

describe('localHour', () => {
  it('convierte a la zona horaria', () => {
    expect(localHour(at('2026-12-08T03:00:00Z'), TZ)).toBe(0);
    expect(localHour(at('2026-12-08T02:59:00Z'), TZ)).toBe(23);
  });
});
