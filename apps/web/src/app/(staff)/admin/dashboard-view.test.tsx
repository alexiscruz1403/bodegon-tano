import { type DashboardSummary } from '@gastro/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DashboardBody } from './dashboard-view';

const byStatus = {
  PENDING: 0,
  CONFIRMED: 0,
  PREPARING: 0,
  READY: 0,
  DELIVERED: 0,
  CANCELLED: 0,
};

function summary(partial: Partial<DashboardSummary>): DashboardSummary {
  return {
    date: '2026-12-08',
    ordersCount: 0,
    cancelledCount: 0,
    byStatus,
    revenue: '0.00',
    avgTicket: null,
    topProducts: [],
    avgPrepMinutes: null,
    byHour: Array.from({ length: 24 }, () => 0),
    ...partial,
  };
}

const text = (el: HTMLElement) => el.textContent?.replace(/\s/g, ' ');

describe('DashboardBody', () => {
  it('muestra los KPI con montos con separador de miles', () => {
    const byHour = Array.from({ length: 24 }, () => 0);
    byHour[12] = 2;
    byHour[13] = 1;
    render(
      <DashboardBody
        summary={summary({
          ordersCount: 3,
          cancelledCount: 1,
          revenue: '45200.00',
          avgTicket: '15066.67',
          avgPrepMinutes: 18,
          topProducts: [{ productName: 'Empanada', quantity: 12, revenue: '12000.00' }],
          byHour,
        })}
      />,
    );
    expect(screen.getByText('1 cancelado')).toBeInTheDocument();
    expect(text(screen.getByText('Facturado').nextElementSibling as HTMLElement)).toMatch(
      /45\.200/,
    );
    expect(text(screen.getByText('Ticket promedio').nextElementSibling as HTMLElement)).toMatch(
      /15\.066,67/,
    );
    expect(screen.getByText('18 min')).toBeInTheDocument();
    expect(screen.getByText('Empanada')).toBeInTheDocument();
    expect(screen.getByLabelText('12 h: 2 pedidos')).toBeInTheDocument();
  });

  it('día sin pedidos: estado vacío y sin datos en los promedios', () => {
    render(<DashboardBody summary={summary({})} />);
    expect(screen.getByText('Sin pedidos este día')).toBeInTheDocument();
    expect(screen.getAllByText('Sin datos')).toHaveLength(2);
  });
});
