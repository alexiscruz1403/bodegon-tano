'use client';

import {
  ACTIVE_ORDER_STATUSES,
  ORDER_SOURCE_LABEL,
  type OrderStatus,
  type OrderSummary,
} from '@gastro/shared';
import { Plus, QrCode, Receipt } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { OrderPanel, orderWho } from '@/components/orders/order-panel';
import { PickupDialog } from '@/components/orders/pickup-dialog';
import { StatusBadge } from '@/components/orders/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { EmptyState, ErrorBanner, Loading } from '@/components/ui/states';
import { formatAgo, formatMoney } from '@/lib/format';
import { useBranchOrders, useOrder } from '@/lib/orders';
import { LiveIndicator } from '@/components/ui/live-indicator';
import { useCurrentBranch } from '@/lib/branch';
import { useSession } from '@/lib/session';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

/** Entregado en el salón pero sin cobrar: sigue en caja hasta que se cobre. */
const toCharge = (o: OrderSummary) => o.status === 'DELIVERED' && o.paymentStatus === 'UNPAID';
const inStatus =
  (...statuses: OrderStatus[]) =>
  (o: OrderSummary) =>
    statuses.includes(o.status);

const FILTERS: { id: string; label: string; match: (o: OrderSummary) => boolean }[] = [
  { id: 'all', label: 'Todos', match: () => true },
  { id: 'pending', label: 'Por confirmar', match: inStatus('PENDING') },
  { id: 'progress', label: 'En curso', match: inStatus('CONFIRMED', 'PREPARING') },
  { id: 'ready', label: 'Listos', match: inStatus('READY') },
  { id: 'charge', label: 'Por cobrar', match: toCharge },
];

const ACTIVE_QUERY = { status: ACTIVE_ORDER_STATUSES.join(','), limit: 100 };
const TO_CHARGE_QUERY = {
  status: 'DELIVERED',
  type: 'DINE_IN',
  paymentStatus: 'UNPAID',
  limit: 100,
} as const;

/** Caja: pedidos abiertos y los de mesa entregados sin cobrar, con detalle y acciones (RF-ORD-02/06/07/10). */
export function Cashier() {
  const { data: user } = useSession();
  const branch = useCurrentBranch();
  const router = useRouter();
  const params = useSearchParams();
  const selectedId = params.get('pedido');
  const [filter, setFilter] = useState(FILTERS[0]!.id);
  const [, tick] = useState(0);
  const [pickupOpen, setPickupOpen] = useState(false);

  const list = useBranchOrders(branch?.id, ACTIVE_QUERY, { live: true });
  const charge = useBranchOrders(branch?.id, TO_CHARGE_QUERY, { live: true });
  const orders = useMemo(() => list.data?.data ?? [], [list.data]);
  // Los de mesa entregados y sin cobrar van al final: primero lo que todavía está en curso.
  const all = useMemo(() => [...orders, ...(charge.data?.data ?? [])], [orders, charge.data]);
  const visible = all.filter(FILTERS.find((f) => f.id === filter)!.match);
  const selected = useOrder(selectedId, { live: true });
  // En pantallas chicas el detalle se abre en un panel en lugar de ir debajo de la lista.
  const wide = useMediaQuery('(min-width: 1280px)', true);

  const select = (id: string | null) =>
    router.replace(id ? `/caja?pedido=${id}` : '/caja', { scroll: false });

  // Aviso de pedidos nuevos: llegan por socket (o por el refresco si el socket está caído).
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!list.data) return;
    const ids = new Set(orders.map((o) => o.id));
    if (known.current) {
      const fresh = orders.filter((o) => !known.current!.has(o.id) && o.status === 'PENDING');
      for (const o of fresh) toast(`Nuevo pedido #${o.orderNumber}`, { description: orderWho(o) });
    }
    known.current = ids;
  }, [list.data, orders]);

  // "hace N min" se mantiene al día sin esperar al próximo refresco.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // J / K para moverse entre pedidos.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [role="dialog"]')) return;
      if (e.key !== 'j' && e.key !== 'k') return;
      const i = visible.findIndex((o) => o.id === selectedId);
      const next = e.key === 'j' ? i + 1 : i - 1;
      const o = visible[Math.max(0, Math.min(visible.length - 1, i === -1 ? 0 : next))];
      if (o) select(o.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!user) return <Loading />;

  const detail = selected.data ? (
    <OrderPanel order={selected.data} role={user.role} />
  ) : selected.isError ? (
    <ErrorBanner error={selected.error} />
  ) : (
    <Loading />
  );

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl tracking-tight">Caja</h1>
        <LiveIndicator />
        {branch && (
          <Dialog open={pickupOpen} onOpenChange={setPickupOpen}>
            <Button
              variant="secondary"
              className="ml-auto"
              onClick={() => setPickupOpen(true)}
              aria-label="Entregar por código"
            >
              <QrCode aria-hidden />
              <span>
                Entregar<span className="hidden sm:inline"> por código</span>
              </span>
            </Button>
            {pickupOpen && (
              <PickupDialog branchId={branch.id} onDone={() => setPickupOpen(false)} />
            )}
          </Dialog>
        )}
        <Button className={cn(!branch && 'ml-auto')} asChild>
          <Link href="/caja/nuevo" aria-label="Nuevo pedido">
            <Plus aria-hidden />
            <span>
              Nuevo<span className="hidden sm:inline"> pedido</span>
            </span>
          </Link>
        </Button>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(360px,440px)]">
        <div className="min-w-0">
          <div
            className="mb-3 grid grid-cols-[repeat(auto-fit,minmax(128px,1fr))] rounded-md bg-sunk p-0.5 text-sm"
            role="group"
            aria-label="Filtro"
          >
            {FILTERS.map((f) => {
              const count = all.filter(f.match).length;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'rounded-[7px] px-3 py-2 font-medium whitespace-nowrap text-mute transition-colors sm:py-1.5',
                    filter === f.id && 'bg-panel text-ink shadow-mise',
                  )}
                >
                  {f.label}
                  <span className="ml-1.5 tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          {list.isPending ? (
            <Loading />
          ) : list.isError ? (
            <ErrorBanner error={list.error} />
          ) : visible.length === 0 ? (
            <div className="rounded-xl bg-panel shadow-mise">
              <EmptyState icon={Receipt} title="No hay pedidos acá">
                Los pedidos nuevos aparecen solos.
              </EmptyState>
            </div>
          ) : (
            <ul className="overflow-hidden rounded-xl bg-panel shadow-mise">
              {visible.map((o) => (
                <OrderRow
                  key={o.id}
                  order={o}
                  active={o.id === selectedId}
                  onSelect={() => select(o.id)}
                />
              ))}
            </ul>
          )}
          <p className="mt-2 hidden text-xs text-faint xl:block">
            Atajos: J y K para moverse entre pedidos.
          </p>
        </div>

        {wide && (
          <aside className="sticky top-4 self-start rounded-xl bg-panel p-5 shadow-mise">
            {!selectedId ? (
              <p className="py-10 text-center text-sm text-mute">
                Elegí un pedido para ver el detalle.
              </p>
            ) : (
              detail
            )}
          </aside>
        )}
      </div>

      {!wide && (
        <Dialog open={Boolean(selectedId)} onOpenChange={(open) => !open && select(null)}>
          <SheetContent title="Detalle del pedido">{detail}</SheetContent>
        </Dialog>
      )}
    </section>
  );
}

function OrderRow({
  order: o,
  active,
  onSelect,
}: {
  order: OrderSummary;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <li className="border-b last:border-b-0">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'grid w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sunk sm:grid-cols-[56px_minmax(0,1fr)_auto]',
          active && 'bg-sunk shadow-[inset_3px_0_0_var(--acc)]',
        )}
      >
        <b className="text-lg">#{o.orderNumber}</b>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{orderWho(o)}</span>
          <span className="flex flex-wrap gap-x-2.5 text-[13px] text-mute">
            <span>{ORDER_SOURCE_LABEL[o.source]}</span>
            <span>{formatAgo(o.createdAt)}</span>
            <span className="tabular-nums">{formatMoney(o.total)}</span>
          </span>
        </span>
        <span className="grid justify-items-end gap-1">
          <StatusBadge status={o.status} />
          {toCharge(o) && <span className="text-xs font-semibold text-warn">Sin cobrar</span>}
        </span>
      </button>
    </li>
  );
}
