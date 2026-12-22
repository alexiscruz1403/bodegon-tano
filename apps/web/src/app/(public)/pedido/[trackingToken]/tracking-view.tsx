'use client';

import {
  type OrderStatus,
  type PublicOrder,
  RealtimeEvent,
  canCustomerCancel,
  isFinalStatus,
} from '@gastro/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Check, CircleAlert, PackageCheck, SearchX, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AppHead } from '@/components/install/app-head';
import { InstallBanner } from '@/components/install/install-banner';
import { StatusBadge } from '@/components/orders/status-badge';
import { Button } from '@/components/ui/button';
import { HoldButton } from '@/components/ui/hold-button';
import { RefreshButton } from '@/components/ui/refresh-button';
import { DetailSkeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/components/ui/states';
import { ApiRequestError } from '@/lib/api-client';
import { branchApp } from '@/lib/app-manifest';
import { formatMoney, formatTime } from '@/lib/format';
import { orderKeys, useCancelTracking, useTracking } from '@/lib/orders';
import { usePublicRoom } from '@/lib/realtime';
import { cn } from '@/lib/utils';

const FLOW: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'DELIVERED'];

function steps(order: PublicOrder) {
  const takeaway = order.type === 'TAKEAWAY';
  return [
    { status: 'PENDING', label: 'Recibido', at: order.createdAt },
    { status: 'CONFIRMED', label: 'Confirmado por el local', at: order.confirmedAt },
    { status: 'PREPARING', label: 'En preparación', at: order.preparingAt },
    {
      status: 'READY',
      label: takeaway ? 'Listo para retirar' : 'Listo',
      at: order.readyAt,
    },
    { status: 'DELIVERED', label: 'Entregado', at: order.deliveredAt },
  ] as const;
}

export function TrackingView({ token }: { token: string }) {
  const { data: order, error, isPending, isError } = useTracking(token);
  const cancel = useCancelTracking(token);
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: orderKeys.tracking(token) });
  // En vivo hasta que el pedido termina: cada cambio de estado vuelve a pedir el detalle.
  const live = order ? !isFinalStatus(order.status) : true;
  const realtime = usePublicRoom(
    live ? { room: 'order', trackingToken: token } : null,
    { [RealtimeEvent.ORDER_STATUS_CHANGED]: refresh },
    refresh,
  );
  const offline = isError || (live && realtime.offlineSince !== null);
  const now = useMinuteClock();

  if (isPending) {
    return (
      <main className="mx-auto min-h-dvh max-w-[560px] bg-panel px-[18px] pt-6 pb-10 sm:my-6 sm:min-h-0 sm:rounded-3xl sm:shadow-mise">
        <DetailSkeleton rows={5} />
      </main>
    );
  }
  if (!order) {
    const notFound = error instanceof ApiRequestError && error.status === 404;
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-sunk text-mute">
            <SearchX className="size-5" aria-hidden />
          </span>
          <h1 className="mb-1.5 text-xl">
            {notFound ? 'No encontramos este pedido' : 'No pudimos cargar tu pedido'}
          </h1>
          <p className="max-w-[36ch] text-sm text-mute">
            {notFound
              ? 'Revisá que el link esté completo o pedile ayuda al personal.'
              : errorMessage(error)}
          </p>
        </div>
      </main>
    );
  }

  const menuHref = `/r/${order.restaurant.slug}/${order.branch.slug}`;
  const app = branchApp(order);
  const cancelled = order.status === 'CANCELLED';
  const current = FLOW.indexOf(order.status);

  return (
    <main className="mx-auto min-h-dvh max-w-[560px] bg-panel px-[18px] pt-6 pb-10 sm:my-6 sm:min-h-0 sm:rounded-3xl sm:shadow-mise">
      <AppHead app={app} />
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] text-mute">
            {order.restaurant.name}, {order.branch.name}
          </p>
          <h1 className="mt-1 text-[56px] leading-none font-bold tracking-tight">
            #{order.orderNumber}
          </h1>
          <p className="mt-2 text-sm text-mute">
            {order.table ? `Mesa ${order.table.label}` : `Retira ${order.customerName ?? ''}`}
          </p>
        </div>
        <div className="text-right">
          <span className="flex items-center gap-1">
            <StatusBadge status={order.status} />
            <RefreshButton className="-mr-2" keys={[orderKeys.tracking(token)]} />
          </span>
          {!cancelled && order.status !== 'DELIVERED' && (
            <p className="mt-2 text-xs text-ok" aria-live="polite">
              {offline ? '' : realtime.connected ? 'En vivo' : ''}
            </p>
          )}
        </div>
      </header>

      {offline && (
        <p
          role="status"
          className="mt-4 flex items-center gap-2 rounded-md bg-sunk px-3 py-2 text-sm text-mute"
        >
          <WifiOff className="size-4" aria-hidden />
          Sin conexión. Reintentando…
        </p>
      )}

      {!order.table && !cancelled && (
        <section className="mt-5 rounded-xl bg-sunk p-4 text-center">
          <p className="text-[13px] text-mute">Código de retiro</p>
          <p className="mt-1 font-mono text-[32px] font-bold tracking-[0.3em]">
            {order.pickupCode}
          </p>
          <p className="mt-1 text-[13px] text-mute">
            Decí el número y este código en el mostrador.
          </p>
        </section>
      )}

      {order.status === 'READY' && (
        <section role="status" className="mt-5 flex gap-3 rounded-xl bg-ok/12 p-4 text-ok">
          <PackageCheck className="size-7 shrink-0" aria-hidden />
          <div>
            <b className="block text-lg">
              {order.table ? '¡Tu pedido está listo!' : '¡Tu pedido está listo para retirar!'}
            </b>
            <span className="text-sm">
              {order.table
                ? 'Ya te lo llevan a la mesa.'
                : 'Acercate al mostrador y mostrá el número y el código.'}
            </span>
          </div>
        </section>
      )}

      {cancelled ? (
        <section className="mt-6 rounded-xl bg-bad/10 p-4 text-bad">
          <p className="flex items-center gap-2 font-semibold">
            <CircleAlert className="size-4" aria-hidden />
            Pedido cancelado
          </p>
          {order.cancelReason && <p className="mt-1 text-sm">{order.cancelReason}</p>}
          <Button className="mt-4" variant="secondary" asChild>
            <Link href={menuHref}>Volver a la carta</Link>
          </Button>
        </section>
      ) : (
        <ol className="mt-6" aria-label="Estado del pedido">
          {steps(order).map((step, i) => {
            const done = i <= current;
            const active = i === current;
            return (
              <li key={step.status} className="relative flex gap-3 pb-5 last:pb-0">
                {i < FLOW.length - 1 && (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-7 bottom-0 left-[13px] w-0.5',
                      i < current ? 'bg-ok' : 'bg-line',
                    )}
                  />
                )}
                <span
                  className={cn(
                    'relative grid size-7 shrink-0 place-items-center rounded-full border-2',
                    done ? 'border-ok bg-ok text-white' : 'border-line bg-panel',
                    active && 'ring-4 ring-ok/20',
                  )}
                >
                  {done && <Check className="size-4" aria-hidden />}
                </span>
                <span className="pt-0.5">
                  <span className={cn('block font-semibold', !done && 'text-mute')}>
                    {step.label}
                    {active && <span className="sr-only"> (estado actual)</span>}
                  </span>
                  {step.at && done ? (
                    <span className="text-[13px] text-mute">
                      {formatTime(step.at)}
                      {active && step.status === 'PREPARING' && remaining(order, now)}
                    </span>
                  ) : (
                    order.status === 'PENDING' &&
                    i === 1 && (
                      <span className="text-[13px] text-mute">
                        Esperando confirmación. Suele tardar menos de 2 min.
                      </span>
                    )
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <InstallBanner app={app} className="mt-6" />

      <details className="mt-6 rounded-xl bg-sunk px-4 py-3">
        <summary className="cursor-pointer font-semibold">
          Ver detalle
          <span className="float-right tabular-nums">{formatMoney(order.total)}</span>
        </summary>
        <ul className="mt-2">
          {order.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-3 border-t py-2 text-sm">
              <span>
                {item.quantity > 1 && `${item.quantity}× `}
                {item.productName}
                {(item.variantName || item.modifiers.length > 0) && (
                  <span className="block text-[13px] text-mute">
                    {[item.variantName, ...item.modifiers.map((m) => m.name)]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                )}
                {item.notes && (
                  <span className="block text-[13px] text-mute italic">“{item.notes}”</span>
                )}
              </span>
              <span>{formatMoney(item.subtotal)}</span>
            </li>
          ))}
        </ul>
        {order.notes && <p className="border-t pt-2 text-sm text-mute">Nota: {order.notes}</p>}
        <p className="flex justify-between border-t pt-2 font-bold">
          <span>Total</span>
          <span>{formatMoney(order.total)}</span>
        </p>
        <p className="text-[13px] text-mute">Se paga en el local.</p>
      </details>

      {canCustomerCancel(order.status) && (
        <div className="mt-6 text-center">
          <HoldButton
            duration={1200}
            disabled={cancel.isPending}
            onComplete={() =>
              cancel.mutate(undefined, {
                onSuccess: () => toast.success('Cancelaste el pedido'),
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            Mantené para cancelar el pedido
          </HoldButton>
          <p className="mt-2 text-xs text-mute">Podés cancelarlo hasta que el local lo confirme.</p>
        </div>
      )}

      {!cancelled && (
        <div className="mt-6 text-center">
          <Button variant="ghost" asChild>
            <Link href={menuHref}>Volver a la carta</Link>
          </Button>
        </div>
      )}
    </main>
  );
}

/** ", faltan ~12 min" mientras se prepara, según el producto más lento. */
function remaining(order: PublicOrder, now: number): string {
  if (!order.preparingAt || order.estimatedMinutes <= 0) return '';
  const left = Math.ceil(
    order.estimatedMinutes - (now - new Date(order.preparingAt).getTime()) / 60_000,
  );
  return left > 0 ? `, faltan ~${left} min` : ', ya casi';
}

/** Re-render cada 30 s para el tiempo restante. */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
