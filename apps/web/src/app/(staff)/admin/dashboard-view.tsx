'use client';

import { type DashboardSummary } from '@gastro/shared';
import { BarChart3 } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, ErrorBanner, Loading } from '@/components/ui/states';
import { useCurrentBranch } from '@/lib/branch';
import { localDate, useDashboard } from '@/lib/dashboard';
import { formatMoney, plural } from '@/lib/format';
import { cn } from '@/lib/utils';

type Preset = 'today' | 'yesterday' | 'custom';

/** Resumen del día de la sucursal (etapa 6): pedidos, ticket, más vendidos y preparación. */
export function DashboardView() {
  const branch = useCurrentBranch();
  const [preset, setPreset] = useState<Preset>('today');
  const [custom, setCustom] = useState(() => localDate(2));
  const date = preset === 'today' ? undefined : preset === 'yesterday' ? localDate(1) : custom;
  const query = useDashboard(branch?.id, date);

  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl tracking-tight">Resumen</h1>
          {branch && <p className="text-sm text-mute">Sucursal {branch.name}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Día"
            className="flex gap-0.5 rounded-md bg-sunk p-0.5 text-sm"
          >
            {(
              [
                ['today', 'Hoy'],
                ['yesterday', 'Ayer'],
                ['custom', 'Otro día'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={preset === id}
                onClick={() => setPreset(id)}
                className={cn(
                  'min-h-8 rounded-sm px-3 font-medium text-mute transition-colors hover:text-ink',
                  preset === id && 'bg-panel text-ink shadow-mise',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <input
              type="date"
              aria-label="Fecha"
              value={custom}
              max={localDate(0)}
              onChange={(e) => e.target.value && setCustom(e.target.value)}
              className="min-h-9 rounded-md bg-panel px-2.5 text-sm shadow-[inset_0_0_0_1px_var(--line2)]"
            />
          )}
        </div>
      </header>

      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBanner error={query.error} />
      ) : (
        <div
          className={cn('grid gap-6 transition-opacity', query.isPlaceholderData && 'opacity-70')}
        >
          <DashboardBody summary={query.data} />
        </div>
      )}
    </section>
  );
}

export function DashboardBody({ summary }: { summary: DashboardSummary }) {
  const empty = summary.ordersCount === 0 && summary.cancelledCount === 0;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Pedidos"
          value={String(summary.ordersCount)}
          hint={
            summary.cancelledCount > 0
              ? plural(summary.cancelledCount, 'cancelado')
              : 'Sin cancelaciones'
          }
        />
        <Kpi label="Facturado" value={formatMoney(summary.revenue)} hint="Sin cancelados" />
        <Kpi
          label="Ticket promedio"
          value={summary.avgTicket ? formatMoney(summary.avgTicket) : 'Sin datos'}
        />
        <Kpi
          label="Preparación promedio"
          value={summary.avgPrepMinutes === null ? 'Sin datos' : `${summary.avgPrepMinutes} min`}
          hint="De preparando a listo"
        />
      </dl>

      {empty ? (
        <div className="rounded-xl bg-panel shadow-mise">
          <EmptyState icon={BarChart3} title="Sin pedidos este día">
            Cuando entren pedidos vas a ver acá los más vendidos y el movimiento por hora.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <TopProducts summary={summary} />
          <ByHour byHour={summary.byHour} />
        </div>
      )}
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-panel p-4 shadow-mise">
      <dt className="text-sm text-mute">{label}</dt>
      <dd className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-faint">{hint}</dd>}
    </div>
  );
}

function TopProducts({ summary }: { summary: DashboardSummary }) {
  const max = Math.max(1, ...summary.topProducts.map((p) => p.quantity));
  return (
    <div className="rounded-xl bg-panel p-5 shadow-mise">
      <h2 className="mb-4 font-semibold">Más vendidos</h2>
      {summary.topProducts.length === 0 ? (
        <p className="text-sm text-mute">Todavía no hay ventas.</p>
      ) : (
        <ol className="grid gap-3">
          {summary.topProducts.map((p) => (
            <li key={p.productName} className="grid gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium">{p.productName}</span>
                <span className="shrink-0 text-mute tabular-nums">
                  {p.quantity} u. <span className="text-faint">({formatMoney(p.revenue)})</span>
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-sunk" aria-hidden>
                <div
                  className="h-full rounded-full bg-acc"
                  style={{ width: `${(p.quantity / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ByHour({ byHour }: { byHour: number[] }) {
  const active = byHour.flatMap((n, h) => (n > 0 ? [h] : []));
  const from = Math.min(...active);
  const to = Math.max(...active);
  const hours = active.length === 0 ? [] : byHour.slice(from, to + 1).map((n, i) => [from + i, n]);
  const max = Math.max(1, ...byHour);
  return (
    <div className="rounded-xl bg-panel p-5 shadow-mise">
      <h2 className="mb-4 font-semibold">Pedidos por hora</h2>
      {hours.length === 0 ? (
        <p className="text-sm text-mute">Sin pedidos activos.</p>
      ) : (
        <ul className="flex h-40 items-end gap-1.5" aria-label="Pedidos por hora">
          {hours.map(([hour, n]) => (
            <li
              key={hour}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
              aria-label={`${hour} h: ${plural(n!, 'pedido')}`}
            >
              <span className="text-[11px] text-mute tabular-nums">{n! > 0 ? n : ''}</span>
              <div
                className="w-full max-w-8 rounded-t-sm bg-acc/80"
                style={{ height: `${(n! / max) * 100}%`, minHeight: n! > 0 ? 4 : 0 }}
              />
              <span className="text-[11px] text-faint tabular-nums">{hour}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
