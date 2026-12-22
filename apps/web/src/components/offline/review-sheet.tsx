'use client';

import { ITEM_STATUS_LABEL, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL } from '@gastro/shared';
import { Button } from '@/components/ui/button';
import { SheetContent } from '@/components/ui/dialog';
import { formatMoney, formatTime } from '@/lib/format';
import { type Change, type OutboxEntry, outbox } from '@/lib/outbox/store';

function describe(change: Change): string {
  switch (change.kind) {
    case 'status':
      return `Pasar a ${ORDER_STATUS_LABEL[change.status].toLowerCase()}`;
    case 'item':
      return `Un producto a ${ITEM_STATUS_LABEL[change.status].toLowerCase()}`;
    case 'payment':
      return `Cobro de ${formatMoney(change.total)}, ${PAYMENT_METHOD_LABEL[change.method].toLowerCase()}`;
  }
}

/** Cambios que no se enviaron solos, por pedido: la persona decide qué hacer con cada uno. */
export function ReviewSheet({ entries, userId }: { entries: OutboxEntry[]; userId: string }) {
  const groups = [...new Set(entries.map((e) => e.orderId))].map(
    (id) => [id, entries.filter((e) => e.orderId === id)] as const,
  );
  return (
    <SheetContent
      title="Cambios para revisar"
      description="Se hicieron sin conexión y todavía no se aplicaron."
    >
      <ul className="grid gap-3">
        {groups.map(([orderId, changes]) => (
          <li key={orderId} className="rounded-xl bg-sunk p-4">
            <b className="text-lg">Pedido #{changes[0]!.orderNumber}</b>
            <p className="text-sm text-warn">{changes[0]!.review}</p>
            <ul className="mt-2">
              {changes.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 border-t py-1.5 text-sm">
                  <span>{describe(e.change)}</span>
                  <span className="shrink-0 text-mute tabular-nums">{formatTime(e.createdAt)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => outbox.discard(userId, orderId)}>
                Descartar
              </Button>
              <Button size="sm" onClick={() => outbox.confirm(userId, orderId)}>
                Enviar igual
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </SheetContent>
  );
}
