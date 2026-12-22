'use client';

import {
  ORDER_SOURCE_LABEL,
  ORDER_STATUS_LABEL,
  ORDER_TYPE_LABEL,
  type OrderListQuery,
  PAYMENT_STATUS_LABEL,
  type PaymentStatus,
  Role,
} from '@gastro/shared';
import { ClipboardList, Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useState } from 'react';
import { orderWho } from '@/components/orders/order-panel';
import { StatusBadge } from '@/components/orders/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { RefreshButton } from '@/components/ui/refresh-button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/ui/states';
import { useCurrentBranch } from '@/lib/branch';
import { useAreas, useWaiters } from '@/lib/floor';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useBranchOrders } from '@/lib/orders';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 20;
const FILTER_KEYS = [
  'status',
  'type',
  'from',
  'to',
  'waiterId',
  'tableId',
  'paymentStatus',
] as const;
type FilterKey = (typeof FILTER_KEYS)[number] | 'q' | 'page';

/** Historial con filtros (RF-ORD-09). Los filtros viven en la URL: se pueden compartir. */
export function OrdersHistory() {
  const { data: user } = useSession();
  const branch = useCurrentBranch();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const role = user?.role;
  const seesFloor = role === Role.ADMIN || role === Role.CASHIER || role === Role.WAITER;
  const seesWaiters = role === Role.ADMIN || role === Role.CASHIER;
  const waiters = useWaiters(seesWaiters ? branch?.id : undefined);
  const areas = useAreas(seesFloor ? branch?.id : undefined, { includeInactive: true });
  const tables = (areas.data ?? []).flatMap((a) =>
    a.tables.map((t) => ({ id: t.id, label: `${t.label} (${a.name})` })),
  );

  const get = (key: FilterKey) => params.get(key) ?? '';
  const page = Math.max(1, Number(get('page')) || 1);
  const setParams = (changes: Partial<Record<FilterKey, string>>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    // Cambiar un filtro vuelve a la primera página.
    if (!('page' in changes)) next.delete('page');
    const search = next.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  };
  const setPage = (p: number) => setParams({ page: p > 1 ? String(p) : '' });

  // El texto se escribe local y llega a la URL ya diferido, para no reemplazarla en cada tecla.
  const [q, setQ] = useState(get('q'));
  const deferredQ = useDeferredValue(q.trim());
  useEffect(() => {
    if (deferredQ !== (params.get('q') ?? '')) setParams({ q: deferredQ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredQ]);

  const filters: OrderListQuery = {
    page,
    limit: PAGE_SIZE,
    status: get('status') || undefined,
    type: (get('type') || undefined) as OrderListQuery['type'],
    from: get('from') || undefined,
    to: get('to') || undefined,
    waiterId: get('waiterId') || undefined,
    tableId: get('tableId') || undefined,
    paymentStatus: (get('paymentStatus') || undefined) as PaymentStatus | undefined,
    q: get('q') || undefined,
  };
  const filtered = FILTER_KEYS.some((k) => get(k)) || Boolean(get('q'));
  const list = useBranchOrders(branch?.id, filters);
  const total = list.data?.meta.total ?? 0;
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-3">
        <h1 className="text-3xl tracking-tight">Pedidos</h1>
        <RefreshButton keys={[['orders']]} />
      </div>
      <p className="mb-5 text-mute">
        {user?.role === 'WAITER'
          ? 'Los pedidos que cargaste o atendiste.'
          : user?.role === 'COOK'
            ? 'Los pedidos de hoy.'
            : 'Historial de la sucursal, del más reciente al más antiguo.'}
      </p>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end">
        <label className="relative col-span-2 sm:w-64">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-mute"
            aria-hidden
          />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="N° de pedido o nombre"
            aria-label="Buscar por número o nombre"
            className="pl-9"
          />
        </label>
        <NativeSelect
          aria-label="Estado"
          value={get('status')}
          onChange={(e) => setParams({ status: e.target.value })}
        >
          <option value="">Todos los estados</option>
          {Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Tipo"
          value={get('type')}
          onChange={(e) => setParams({ type: e.target.value })}
        >
          <option value="">Salón y retiro</option>
          {Object.entries(ORDER_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        {role !== Role.COOK && (
          <NativeSelect
            aria-label="Cobro"
            value={get('paymentStatus')}
            onChange={(e) => setParams({ paymentStatus: e.target.value })}
          >
            <option value="">Cobrados y sin cobrar</option>
            {Object.entries(PAYMENT_STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        )}
        {seesWaiters && (
          <NativeSelect
            aria-label="Mozo"
            value={get('waiterId')}
            onChange={(e) => setParams({ waiterId: e.target.value })}
          >
            <option value="">Todos los mozos</option>
            {waiters.data?.map((w) => (
              <option key={w.id} value={w.id}>
                {w.fullName}
              </option>
            ))}
          </NativeSelect>
        )}
        {seesFloor && tables.length > 0 && (
          <NativeSelect
            aria-label="Mesa"
            value={get('tableId')}
            onChange={(e) => setParams({ tableId: e.target.value })}
          >
            <option value="">Todas las mesas</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
        )}
        {role !== Role.COOK && (
          <>
            <label className="grid gap-0.5 text-[12.5px] text-mute">
              Desde
              <Input
                type="date"
                value={get('from')}
                max={get('to') || undefined}
                onChange={(e) => setParams({ from: e.target.value })}
              />
            </label>
            <label className="grid gap-0.5 text-[12.5px] text-mute">
              Hasta
              <Input
                type="date"
                value={get('to')}
                min={get('from') || undefined}
                onChange={(e) => setParams({ to: e.target.value })}
              />
            </label>
          </>
        )}
        {filtered && (
          <Button
            variant="ghost"
            className="col-span-2 justify-self-start"
            onClick={() => {
              setQ('');
              router.replace(pathname, { scroll: false });
            }}
          >
            <X aria-hidden />
            Limpiar filtros
          </Button>
        )}
      </div>

      {list.isPending ? (
        <ListSkeleton rows={8} />
      ) : list.isError ? (
        <ErrorBanner error={list.error} />
      ) : list.data.data.length === 0 ? (
        <div className="rounded-xl bg-panel shadow-mise">
          <EmptyState icon={ClipboardList} title="No hay pedidos">
            {filtered ? 'Probá con otros filtros.' : 'Todavía no se cargó ningún pedido.'}
          </EmptyState>
        </div>
      ) : (
        <>
          {/* Mobile: tarjetas; la tabla queda para pantallas anchas. */}
          <ul
            className={cn(
              'enter overflow-hidden rounded-xl bg-panel shadow-mise sm:hidden',
              list.isPlaceholderData && 'opacity-70',
            )}
          >
            {list.data.data.map((o) => (
              <li key={o.id} className="border-b last:border-b-0">
                <Link
                  href={`/pedidos/${o.id}`}
                  className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-sunk"
                >
                  <b className="text-lg">#{o.orderNumber}</b>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{orderWho(o)}</span>
                    <span className="flex flex-wrap gap-x-2.5 text-[13px] text-mute">
                      <span className="tabular-nums">{formatDateTime(o.createdAt)}</span>
                      <span>{ORDER_SOURCE_LABEL[o.source]}</span>
                    </span>
                  </span>
                  <span className="grid justify-items-end gap-1">
                    <StatusBadge status={o.status} />
                    <span className="text-sm tabular-nums">{formatMoney(o.total)}</span>
                    {o.status !== 'CANCELLED' && <PaymentTag paid={o.paymentStatus === 'PAID'} />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div
            className={cn(
              'enter relative hidden overflow-x-auto rounded-xl bg-panel shadow-mise sm:block',
              list.isPlaceholderData && 'opacity-70',
            )}
          >
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b text-[12.5px] text-mute">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    N°
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Hora
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Origen
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Mesa o cliente
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Mozo
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Estado
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Cobro
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.data.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => router.push(`/pedidos/${o.id}`)}
                    className="cursor-pointer border-b last:border-b-0 hover:bg-sunk"
                  >
                    <td className="px-4 py-2.5 font-bold">
                      <a
                        href={`/pedidos/${o.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          router.push(`/pedidos/${o.id}`);
                        }}
                        className="focus-visible:underline"
                      >
                        #{o.orderNumber}
                      </a>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                      {formatDateTime(o.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">{ORDER_SOURCE_LABEL[o.source]}</td>
                    <td className="px-4 py-2.5">{orderWho(o)}</td>
                    <td className="px-4 py-2.5 text-mute">{o.waiter?.fullName ?? '-'}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-4 py-2.5">
                      {o.status === 'CANCELLED' ? (
                        <span className="text-mute">-</span>
                      ) : (
                        <PaymentTag paid={o.paymentStatus === 'PAID'} />
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {total > 0 && (
        <nav className="mt-3 flex items-center gap-2" aria-label="Paginación">
          <span className="mr-auto text-sm text-mute">
            {from}–{to} de {total} pedidos
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={to >= total}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </Button>
        </nav>
      )}
    </section>
  );
}

function PaymentTag({ paid }: { paid: boolean }) {
  return (
    <span className={cn('text-[13px] font-semibold', paid ? 'text-ok' : 'text-warn')}>
      {paid ? 'Cobrado' : 'Sin cobrar'}
    </span>
  );
}
