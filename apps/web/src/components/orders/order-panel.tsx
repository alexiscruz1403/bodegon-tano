'use client';

import {
  ORDER_SOURCE_LABEL,
  PAYMENT_METHOD_LABEL,
  type OrderDetail,
  type OrderStatus,
  type Role,
  canCancelOrder,
  canEditOrderItems,
  canRegisterPayment,
  nextStatusesFor,
} from '@gastro/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { UnsentBadge, useIsUnsent } from '@/components/offline/unsent-badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { errorMessage, savedMessage } from '@/components/ui/states';
import { formatAgo, formatMoney, formatTime } from '@/lib/format';
import { useOnline } from '@/lib/connectivity';
import { useChangeStatus } from '@/lib/orders';
import { requestLeave } from '@/lib/unsaved';
import { CancelDialog } from './cancel-dialog';
import { EditItemsSheet } from './edit-items-sheet';
import { PaymentDialog } from './payment-dialog';
import { StatusBadge } from './status-badge';

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'Confirmar',
  PREPARING: 'Pasar a preparación',
  READY: 'Marcar listo',
  DELIVERED: 'Entregar',
};

export function orderWho(o: Pick<OrderDetail, 'table' | 'customerName' | 'type'>): string {
  if (o.table) return `Mesa ${o.table.label}`;
  return o.customerName ? `Retira ${o.customerName}` : 'Para llevar';
}

/** Detalle de un pedido con las acciones que el rol puede hacer en su estado (DESIGN §10.3). */
export function OrderPanel({ order, role }: { order: OrderDetail; role: Role }) {
  const [dialog, setDialog] = useState<'cancel' | 'edit' | 'pay' | null>(null);
  const change = useChangeStatus();
  const online = useOnline();
  const unsent = useIsUnsent(order.id);
  /** Cancelar y modificar van directo al servidor. */
  const blocked = !online || unsent;
  const next = nextStatusesFor(role, order.status);
  const canCancel = canCancelOrder(role, order.status);
  const canEdit = canEditOrderItems(role, order.status);
  const canPay = canRegisterPayment(role, order);
  const lockedForKitchen = !canEdit && (order.status === 'PREPARING' || order.status === 'READY');

  return (
    <article>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">#{order.orderNumber}</h2>
          <p className="mt-0.5 font-semibold">{orderWho(order)}</p>
          <p className="flex flex-wrap gap-x-2.5 text-sm text-mute">
            <span>{ORDER_SOURCE_LABEL[order.source]}</span>
            <span>
              {formatTime(order.createdAt)} ({formatAgo(order.createdAt)})
            </span>
          </p>
        </div>
        <span className="grid justify-items-end gap-1">
          <StatusBadge status={order.status} />
          <UnsentBadge orderId={order.id} />
        </span>
      </header>

      {!order.table && (
        <p className="mt-3 text-sm">
          Código <span className="font-mono font-bold tracking-widest">{order.pickupCode}</span>
          {order.customerPhone && (
            <span className="ml-3 text-mute">Tel. {order.customerPhone}</span>
          )}
        </p>
      )}

      <ul className="mt-4">
        {order.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3 border-b py-2.5">
            <span className="min-w-0">
              <b className="font-semibold">
                <span className="text-mute">{item.quantity}× </span>
                {item.productName}
              </b>
              {(item.variantName || item.modifiers.length > 0) && (
                <span className="block text-[13px] text-mute">
                  {[item.variantName, ...item.modifiers.map((m) => m.name)]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              )}
              {item.notes && (
                <span className="block text-[13px] font-medium text-warn">“{item.notes}”</span>
              )}
            </span>
            <span className="shrink-0">{formatMoney(item.subtotal)}</span>
          </li>
        ))}
      </ul>
      {order.notes && (
        <p className="mt-3 rounded-md bg-warn/10 px-3 py-2 text-sm text-warn">
          Nota: {order.notes}
        </p>
      )}
      <p className="mt-3 flex justify-between text-lg font-bold">
        <span>Total</span>
        <span>{formatMoney(order.total)}</span>
      </p>
      <p className="text-[13px] text-mute">
        {order.paymentStatus === 'PAID'
          ? [
              'Cobrado',
              order.paymentMethod && PAYMENT_METHOD_LABEL[order.paymentMethod].toLowerCase(),
              order.paidAt && `a las ${formatTime(order.paidAt)}`,
            ]
              .filter(Boolean)
              .join(', ')
          : 'Sin cobrar, se paga en el local'}
      </p>

      {order.status === 'CANCELLED' && order.cancelReason && (
        <p className="mt-4 rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">
          Cancelado: {order.cancelReason}
        </p>
      )}

      {(next.length > 0 || canCancel || canEdit || canPay) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {canCancel && (
            <Button variant="danger" disabled={blocked} onClick={() => setDialog('cancel')}>
              Cancelar
            </Button>
          )}
          {canEdit && (
            <Button variant="outline" disabled={blocked} onClick={() => setDialog('edit')}>
              Modificar ítems
            </Button>
          )}
          {canPay && (
            <Button variant="outline" onClick={() => setDialog('pay')}>
              Registrar cobro
            </Button>
          )}
          {next.map((status) => (
            <Button
              key={status}
              className="ml-auto"
              disabled={change.isPending}
              onClick={() =>
                change.mutate(
                  { id: order.id, orderNumber: order.orderNumber, status },
                  {
                    onSuccess: (sent) =>
                      toast.success(
                        sent
                          ? `#${order.orderNumber}: ${ACTION_LABEL[status]?.toLowerCase()}`
                          : savedMessage(order.orderNumber),
                      ),
                    onError: (e) => toast.error(errorMessage(e)),
                  },
                )
              }
            >
              {ACTION_LABEL[status]}
            </Button>
          ))}
        </div>
      )}
      {!online && (canCancel || canEdit) && (
        <p className="mt-3 text-[13px] text-mute">
          {canEdit ? 'Cancelar y modificar necesitan' : 'Cancelar necesita'} conexión.
        </p>
      )}
      {lockedForKitchen && (
        <p className="mt-3 text-[13px] text-mute">
          La cocina ya lo empezó: no se puede modificar. Si falta algo, cargá un pedido nuevo.
        </p>
      )}

      <Dialog open={dialog === 'cancel'} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog === 'cancel' && <CancelDialog order={order} onDone={() => setDialog(null)} />}
      </Dialog>
      <Dialog open={dialog === 'pay'} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog === 'pay' && <PaymentDialog order={order} onDone={() => setDialog(null)} />}
      </Dialog>
      <Dialog
        open={dialog === 'edit'}
        onOpenChange={(o) => !o && requestLeave(() => setDialog(null))}
      >
        {dialog === 'edit' && <EditItemsSheet order={order} onDone={() => setDialog(null)} />}
      </Dialog>
    </article>
  );
}
