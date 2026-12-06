'use client';

import { type KitchenOrder } from '@gastro/shared';
import { Loader2 } from 'lucide-react';
import { formatClock } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Un pedido es "nuevo" para la cocina durante sus primeros 2 minutos en cola. */
const NEW_FOR_SECONDS = 120;

interface Props {
  order: KitchenOrder;
  /** Segundos desde la confirmación, ya ajustados al reloj local. */
  elapsed: number;
  /** Posición en la grilla (1 a 9): atajo de teclado. */
  shortcut: number | null;
  pending: boolean;
  onAction: () => void;
}

export function KitchenTicket({ order, elapsed, shortcut, pending, onAction }: Props) {
  const queued = order.status === 'CONFIRMED';
  const late = elapsed > order.estimatedMinutes * 60;
  const isNew = queued && elapsed < NEW_FOR_SECONDS;
  const who = order.table
    ? `Mesa ${order.table.label}`
    : `Para llevar, ${order.customerName ?? ''}`;

  return (
    <article
      aria-label={`Pedido ${order.orderNumber}`}
      className={cn(
        'kds-ticket flex flex-col overflow-hidden rounded-[14px] bg-k-card shadow-[0_0_0_1px_var(--k-line)]',
        late
          ? 'shadow-[0_0_0_2px_var(--k-late)]'
          : order.modified && 'shadow-[0_0_0_2px_var(--k-mod)]',
      )}
    >
      <header className="flex items-center justify-between px-3.5 pt-3 pb-1.5">
        <b className="text-[26px] leading-tight tracking-[-0.03em]">#{order.orderNumber}</b>
        <span
          className={cn('font-mono text-lg font-semibold', late && 'text-k-late')}
          aria-label={`${Math.floor(elapsed / 60)} minutos desde la confirmación`}
        >
          {formatClock(elapsed)}
        </span>
      </header>
      <div className="flex flex-wrap items-center gap-2 px-3.5 pb-2.5 text-[14.5px] text-k-mute">
        <b className="font-semibold text-k-ink">{who}</b>
        {order.waiter && <span>{order.waiter.fullName}</span>}
        <span className="ml-auto flex gap-1.5">
          {isNew && <Flag className="bg-k-new-bg text-k-new">Nuevo</Flag>}
          {order.modified && <Flag className="bg-k-mod-bg text-k-mod">Modificado</Flag>}
          {late && <Flag className="bg-k-late-bg text-k-late">Demorado</Flag>}
        </span>
      </div>
      <ul className="grow px-3.5">
        {order.items.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-[30px_minmax(0,1fr)] items-start gap-2 border-t border-k-line py-2 text-base font-semibold"
          >
            <span className="text-lg">{item.quantity}×</span>
            <span>
              {item.productName}
              {(item.variantName || item.modifiers.length > 0) && (
                <small className="block text-sm font-medium text-k-mute">
                  {[item.variantName, ...item.modifiers].filter(Boolean).join(', ')}
                </small>
              )}
              {item.notes && (
                <i className="block text-sm font-semibold not-italic text-k-new">{item.notes}</i>
              )}
            </span>
          </li>
        ))}
        {order.notes && (
          <li className="border-t border-k-line py-2 text-sm font-semibold text-k-new">
            Nota: {order.notes}
          </li>
        )}
      </ul>
      <footer className="px-3.5 pt-3 pb-1.5">
        <button
          type="button"
          onClick={onAction}
          disabled={pending}
          className={cn(
            'flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl text-base font-bold transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-60',
            queued ? 'bg-k-btn text-k-ink' : 'bg-k-go text-k-on-go',
          )}
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {queued ? 'Empezar' : 'Listo'}
          {shortcut !== null && (
            <kbd className="ml-1 rounded px-1.5 font-mono text-xs font-semibold opacity-50 ring-1 ring-current">
              {shortcut}
            </kbd>
          )}
        </button>
      </footer>
      <p className="px-3.5 pb-3 text-xs text-k-faint">
        Estimado {order.estimatedMinutes} min, {queued ? 'en cola' : 'en preparación'}
      </p>
    </article>
  );
}

function Flag({ className, children }: { className: string; children: string }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold', className)}>{children}</span>
  );
}
