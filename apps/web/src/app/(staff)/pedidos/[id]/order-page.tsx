'use client';

import { ORDER_STATUS_LABEL, type OrderDetail, PAYMENT_METHOD_LABEL } from '@gastro/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { OrderPanel } from '@/components/orders/order-panel';
import { Button } from '@/components/ui/button';
import { RefreshButton } from '@/components/ui/refresh-button';
import { DetailSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner } from '@/components/ui/states';
import { formatDateTime } from '@/lib/format';
import { orderKeys, useOrder } from '@/lib/orders';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

interface TimelineEntry {
  id: string;
  title: string;
  at: string;
  who: string | null;
  note: string | null;
  payment?: boolean;
}

/** Cambios de estado más el cobro, en orden cronológico. */
function timeline(order: OrderDetail): TimelineEntry[] {
  const entries: TimelineEntry[] = order.history.map((h) => ({
    id: h.id,
    title: h.fromStatus
      ? ORDER_STATUS_LABEL[h.toStatus]
      : `Creado como ${ORDER_STATUS_LABEL[h.toStatus].toLowerCase()}`,
    at: h.createdAt,
    who: h.changedBy?.fullName ?? 'Cliente',
    note: h.note,
  }));
  if (order.paidAt) {
    entries.push({
      id: 'payment',
      title: order.paymentMethod
        ? `Cobrado en ${PAYMENT_METHOD_LABEL[order.paymentMethod].toLowerCase()}`
        : 'Cobrado',
      at: order.paidAt,
      who: null,
      note: null,
      payment: true,
    });
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at));
}

/** Detalle de un pedido con su línea de tiempo de estados y cobro. */
export function OrderPage({ id }: { id: string }) {
  const { data: user } = useSession();
  const order = useOrder(id, { live: true });

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <Button variant="ghost" size="sm" className="-ml-2" asChild>
          <Link href="/pedidos">
            <ArrowLeft aria-hidden />
            Pedidos
          </Link>
        </Button>
        <RefreshButton keys={[orderKeys.detail(id)]} />
      </div>
      {order.isError ? (
        <ErrorBanner error={order.error} />
      ) : !order.data || !user ? (
        <div className="max-w-[760px] rounded-xl bg-panel p-5 shadow-mise">
          <DetailSkeleton />
        </div>
      ) : (
        <div className="enter grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="rounded-xl bg-panel p-5 shadow-mise">
            <OrderPanel order={order.data} role={user.role} />
          </div>
          <aside className="rounded-xl bg-panel p-5 shadow-mise lg:self-start">
            <h2 className="mb-3 text-[15px] font-semibold">Línea de tiempo</h2>
            <ol className="space-y-3 border-l-2 border-line pl-4">
              {timeline(order.data).map((h) => (
                <li key={h.id} className="relative">
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-1.5 -left-[21px] size-2.5 rounded-full',
                      h.payment ? 'bg-ok' : 'bg-acc',
                    )}
                  />
                  <b className="block text-sm">{h.title}</b>
                  <span className="flex gap-2.5 text-[13px] text-mute">
                    <span className="tabular-nums">{formatDateTime(h.at)}</span>
                    {h.who && <span>{h.who}</span>}
                  </span>
                  {h.note && <span className="block text-[13px] text-mute italic">{h.note}</span>}
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}
    </section>
  );
}
