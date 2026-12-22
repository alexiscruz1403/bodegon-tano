'use client';

import { type OrderDetail, type PaymentMethod } from '@gastro/shared';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { errorMessage, savedMessage } from '@/components/ui/states';
import { formatMoney } from '@/lib/format';
import { useRegisterPayment } from '@/lib/orders';
import { PaymentMethodPicker } from './payment-method';

/** Registro manual del cobro (RF-ORD-10): el sistema no procesa pagos, solo deja constancia. */
export function PaymentDialog({ order, onDone }: { order: OrderDetail; onDone: () => void }) {
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const pay = useRegisterPayment();

  return (
    <DialogContent
      title={`Cobrar pedido #${order.orderNumber}`}
      description="Registra cómo pagó el cliente. No procesa el pago."
    >
      <p className="mt-4 flex justify-between rounded-lg bg-sunk px-3 py-2.5 text-lg font-bold">
        <span>Total</span>
        <span className="tabular-nums">{formatMoney(order.total)}</span>
      </p>
      <div className="mt-4">
        <PaymentMethodPicker value={method} onChange={setMethod} />
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button
          disabled={pay.isPending}
          onClick={() =>
            pay.mutate(
              { id: order.id, orderNumber: order.orderNumber, total: order.total, method },
              {
                onSuccess: (sent) => {
                  toast.success(
                    sent
                      ? `#${order.orderNumber}: cobro registrado`
                      : savedMessage(order.orderNumber),
                  );
                  onDone();
                },
                onError: (e) => toast.error(errorMessage(e)),
              },
            )
          }
        >
          {pay.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Registrar cobro
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
