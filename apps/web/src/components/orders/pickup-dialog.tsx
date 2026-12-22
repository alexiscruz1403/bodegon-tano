'use client';

import { type OrderDetail, PICKUP_CODE_ALPHABET, pickupInputSchema } from '@gastro/shared';
import { Loader2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/orders/status-badge';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/components/ui/states';
import { useOnline } from '@/lib/connectivity';
import { formatMoney } from '@/lib/format';
import { useDeliverPickup, useFindPickup } from '@/lib/orders';
import { orderWho } from './order-panel';

/** Solo letras y números del alfabeto del código (sin I, L, O, 0 ni 1). */
const cleanCode = (v: string) =>
  [...v.toUpperCase()]
    .filter((c) => PICKUP_CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, 4);

/**
 * Entrega en mostrador (RF-TRK-03): el cliente dice número y código, se muestra el pedido para
 * revisarlo y se confirma la entrega.
 */
export function PickupDialog({ branchId, onDone }: { branchId: string; onDone: () => void }) {
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState<string | null>(null);
  const online = useOnline();
  const find = useFindPickup(branchId);
  const deliver = useDeliverPickup(branchId);
  const found: OrderDetail | undefined = find.data;

  const reset = () => {
    find.reset();
    setInvalid(null);
  };

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const parsed = pickupInputSchema.safeParse({ orderNumber: number, pickupCode: code });
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? 'Revisá el número y el código.');
      return;
    }
    setInvalid(null);
    find.mutate(parsed.data);
  };

  const onDeliver = () => {
    if (!found) return;
    deliver.mutate(
      { orderNumber: found.orderNumber, pickupCode: found.pickupCode },
      {
        onSuccess: () => {
          toast.success(`Pedido #${found.orderNumber} entregado`);
          onDone();
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  };

  const error = invalid ?? (find.error ? errorMessage(find.error) : null);

  return (
    <DialogContent
      title="Entregar pedido"
      description="Pedile al cliente el número y el código de su pantalla."
    >
      <form onSubmit={onSearch} className="mt-4 grid grid-cols-[1fr_1.2fr] gap-3" noValidate>
        <div>
          <Label htmlFor="pickup-number">Número</Label>
          <Input
            id="pickup-number"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            placeholder="46"
            value={number}
            onChange={(e) => {
              setNumber(e.target.value.replace(/\D/g, '').slice(0, 6));
              reset();
            }}
          />
        </div>
        <div>
          <Label htmlFor="pickup-code">Código</Label>
          <Input
            id="pickup-code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={4}
            placeholder="K7PM"
            className="font-mono tracking-[0.25em] uppercase"
            value={code}
            onChange={(e) => {
              setCode(cleanCode(e.target.value));
              reset();
            }}
          />
        </div>
        {error && (
          <div className="col-span-2 -mt-1.5" role="alert">
            <FieldError message={error} />
          </div>
        )}
        {!online && (
          <p className="col-span-2 text-sm text-mute">
            Buscar por código necesita conexión. Podés entregarlo desde el detalle del pedido.
          </p>
        )}
        {!found && (
          <Button
            type="submit"
            className="col-span-2"
            disabled={!online || find.isPending || !number || code.length !== 4}
          >
            {find.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Buscar pedido
          </Button>
        )}
      </form>

      {found && (
        <section className="mt-4 rounded-xl bg-sunk p-4" aria-live="polite">
          <header className="flex items-center justify-between gap-3">
            <b className="text-lg">
              #{found.orderNumber} <span className="font-semibold">{orderWho(found)}</span>
            </b>
            <StatusBadge status={found.status} />
          </header>
          <ul className="mt-2 text-sm">
            {found.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 border-t py-1.5">
                <span>
                  {item.quantity}× {item.productName}
                  {item.variantName && <span className="text-mute">, {item.variantName}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t pt-2 font-semibold">
            <span>Total</span>
            <span>{formatMoney(found.total)}</span>
          </p>
          {found.paymentStatus === 'UNPAID' && (
            <p className="text-[13px] text-warn">Sin cobrar: cobralo al entregar.</p>
          )}
          {found.status !== 'READY' && (
            <p className="mt-2 text-sm text-mute">
              {found.status === 'DELIVERED'
                ? 'Este pedido ya se entregó.'
                : 'Todavía no está listo: esperá a que la cocina lo marque.'}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={reset}>
              Buscar otro
            </Button>
            <Button
              onClick={onDeliver}
              disabled={!online || found.status !== 'READY' || deliver.isPending}
            >
              {deliver.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Entregar
            </Button>
          </div>
        </section>
      )}

      <p className="mt-4 text-xs text-mute">
        Solo busca pedidos de hoy en esta sucursal. Sin letras confusas: no hay I, L, O, 0 ni 1.
      </p>
    </DialogContent>
  );
}
