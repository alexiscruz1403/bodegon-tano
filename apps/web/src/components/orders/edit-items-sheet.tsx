'use client';

import { type OrderDetail, type OrderItemIssue, type PublicMenu, toCents } from '@gastro/shared';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { priceLines } from '@/components/cart/cart-sheet';
import { Button } from '@/components/ui/button';
import { SheetContent } from '@/components/ui/dialog';
import { ListSkeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/components/ui/states';
import { ApiRequestError } from '@/lib/api-client';
import { formatCents, formatMoney } from '@/lib/format';
import { useStaffMenu, useUpdateItems } from '@/lib/orders';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cartTotals } from '@/stores/cart-store';
import { DraftLineList } from './draft-line-list';
import { fromOrderItems, toItemInputs, useDraftLines } from './draft-lines';
import { ProductPicker } from './product-picker';

/** Modificar ítems de un pedido pendiente o confirmado (RF-ORD-06). */
export function EditItemsSheet({ order, onDone }: { order: OrderDetail; onDone: () => void }) {
  const menu = useStaffMenu(order.branchId);
  return (
    <SheetContent
      title={`Modificar pedido #${order.orderNumber}`}
      description="La cocina ve el cambio resaltado."
    >
      {menu.data ? <Editor order={order} menu={menu.data} onDone={onDone} /> : <ListSkeleton />}
    </SheetContent>
  );
}

function Editor({
  order,
  menu,
  onDone,
}: {
  order: OrderDetail;
  menu: PublicMenu;
  onDone: () => void;
}) {
  const [initial] = useState(() => fromOrderItems(order.items));
  const draft = useDraftLines(initial);
  const [adding, setAdding] = useState(false);
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  const update = useUpdateItems();

  const products = useMemo(
    () => new Map(menu.categories.flatMap((c) => c.products.map((p) => [p.id, p] as const))),
    [menu],
  );
  const priced = priceLines(draft.lines, products);
  const invalid = new Set([
    ...priced.filter((l) => !l.ok).map((l) => l.key),
    ...[...rejected].filter((k) => draft.lines.some((l) => l.key === k)),
  ]);
  const now = cartTotals(priced).subtotalCents;
  const before = toCents(order.total);

  const blocked = draft.lines.length === 0 || invalid.size > 0;

  const save = async () => {
    if (blocked) return false;
    try {
      await update.mutateAsync({ id: order.id, items: toItemInputs(draft.lines) });
    } catch (e) {
      const details = e instanceof ApiRequestError ? e.body.details : undefined;
      if (Array.isArray(details)) {
        setRejected(
          new Set((details as OrderItemIssue[]).flatMap((i) => draft.lines[i.index]?.key ?? [])),
        );
      }
      toast.error(errorMessage(e));
      return false;
    }
    toast.success(`Pedido #${order.orderNumber} actualizado`);
    onDone();
    return true;
  };

  useUnsavedGuard({
    dirty: JSON.stringify(toItemInputs(draft.lines)) !== JSON.stringify(toItemInputs(initial)),
    onSave: save,
    onDiscard: () => draft.reset(initial),
    description: `Cambiaste los productos del pedido #${order.orderNumber}.`,
  });

  return (
    <div className="flex min-h-full flex-col">
      <DraftLineList lines={priced} onQuantity={draft.setQuantity} invalid={invalid} />
      {adding ? (
        <div className="mt-4 rounded-lg bg-sunk p-3">
          <div className="mb-2 flex items-center justify-between">
            <b className="text-sm">Agregar producto</b>
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Listo
            </Button>
          </div>
          <ProductPicker
            compact
            menu={menu}
            onAdd={(line) => {
              draft.add(line, { markNew: true });
              toast.success(`${line.name} agregado`);
            }}
          />
        </div>
      ) : (
        <Button variant="outline" className="mt-4" onClick={() => setAdding(true)}>
          Agregar producto
        </Button>
      )}

      <div className="mt-6 space-y-1 border-t pt-3 text-sm">
        <p className="flex justify-between text-mute">
          <span>Antes</span>
          <span>{formatMoney(order.total)}</span>
        </p>
        <p className="flex justify-between text-base font-bold">
          <span>Ahora</span>
          <span>{formatCents(now)}</span>
        </p>
        {now !== before && (
          <p className="text-right text-[13px] text-mute">
            {now > before ? '+' : '−'}
            {formatCents(Math.abs(now - before))}
          </p>
        )}
      </div>
      <Button
        size="lg"
        className="mt-4 w-full"
        disabled={blocked || update.isPending}
        onClick={() => void save()}
      >
        {update.isPending ? 'Guardando…' : 'Guardar cambios'}
      </Button>
      {draft.lines.length === 0 && (
        <p className="mt-2 text-center text-[13px] text-mute">
          Un pedido sin productos se cancela, no se vacía.
        </p>
      )}
    </div>
  );
}
