'use client';

import {
  type DiningArea,
  type DiningTable,
  type PaymentMethod,
  Role,
  type TableSessionDetail,
  closeBlockers,
  isTransferable,
} from '@gastro/shared';
import { AlertTriangle, Loader2, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PaymentMethodPicker } from '@/components/orders/payment-method';
import { StatusBadge } from '@/components/orders/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  SheetContent,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/components/ui/states';
import { useCloseSession, useOpenSession, useTransfer, useWaiters } from '@/lib/floor';
import { formatMoney, plural } from '@/lib/format';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';

const selectClass =
  'block min-h-10 w-full rounded-md bg-panel px-3 py-2 text-base shadow-[inset_0_0_0_1px_var(--line2)] focus:shadow-[inset_0_0_0_1px_var(--acc)] focus:outline-none md:text-[14.5px]';

export interface FloorUser {
  id: string;
  role: Role;
}

/** Abrir mesa: comensales (stepper) y mozo (DESIGN §12.4). */
export function OpenTableDialog({
  table,
  branchId,
  user,
  open,
  onOpenChange,
}: {
  table: DiningTable;
  branchId: string;
  user: FloorUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const openSession = useOpenSession();
  const waiters = useWaiters(open ? branchId : undefined);
  const [guests, setGuests] = useState(Math.min(2, table.capacity));
  const defaultWaiter = table.assignedWaiter?.id ?? (user.role === Role.WAITER ? user.id : '');
  const [waiterId, setWaiterId] = useState(defaultWaiter);
  const canPick = user.role !== Role.WAITER;

  const submit = () =>
    openSession.mutate(
      { tableId: table.id, guests, waiterId: waiterId || null },
      {
        onSuccess: () => {
          toast.success(`Mesa ${table.label} abierta`);
          onOpenChange(false);
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Abrir la mesa ${table.label}`}
        description={`Capacidad: ${table.capacity}.`}
      >
        <div className="mt-4 grid gap-4">
          <div>
            <Label id="guests-label">Personas</Label>
            <div className="flex items-center gap-3" role="group" aria-labelledby="guests-label">
              <Button
                variant="secondary"
                size="icon"
                aria-label="Una persona menos"
                disabled={guests <= 1}
                onClick={() => setGuests((g) => Math.max(1, g - 1))}
              >
                <Minus aria-hidden />
              </Button>
              <output
                className="w-10 text-center text-2xl font-semibold tabular-nums"
                aria-live="polite"
              >
                {guests}
              </output>
              <Button
                variant="secondary"
                size="icon"
                aria-label="Una persona más"
                disabled={guests >= 40}
                onClick={() => setGuests((g) => Math.min(40, g + 1))}
              >
                <Plus aria-hidden />
              </Button>
              {guests > table.capacity && (
                <span className="text-xs text-warn">Supera la capacidad de la mesa.</span>
              )}
            </div>
          </div>
          <div>
            <Label htmlFor="open-waiter">Mozo</Label>
            <select
              id="open-waiter"
              className={selectClass}
              value={waiterId}
              disabled={!canPick}
              onChange={(e) => setWaiterId(e.target.value)}
            >
              <option value="">Sin mozo</option>
              {(waiters.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-mute">
              El mozo puede tomar mesas libres; asignar a otro es de caja o administración.
            </p>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancelar</Button>
          </DialogClose>
          <Button disabled={openSession.isPending} onClick={submit}>
            {openSession.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Abrir mesa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cerrar mesa: bloqueado si hay pedidos sin entregar (dice cuáles); si no, resumen y total. */
export function CloseTableDialog({
  table,
  session,
  open,
  onOpenChange,
  onClosed,
}: {
  table: DiningTable;
  session: TableSessionDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed?: () => void;
}) {
  const close = useCloseSession();
  const { data: user } = useSession();
  const blockers = closeBlockers(session.orders);
  const served = session.orders.filter((o) => o.status === 'DELIVERED');
  const unpaid = Number(session.unpaidTotal) > 0;
  const canCharge = unpaid && (user?.role === Role.ADMIN || user?.role === Role.CASHIER);
  const [charge, setCharge] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const paymentMethod = canCharge && charge ? method : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        role="alertdialog"
        title={`¿Cerrar la mesa ${table.label}?`}
        description={
          blockers.length > 0
            ? 'Todavía hay pedidos en curso.'
            : 'La mesa queda libre para los próximos clientes.'
        }
      >
        {blockers.length > 0 ? (
          <p className="mt-4 flex gap-2 rounded-lg bg-warn/12 px-3 py-2.5 text-sm text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {blockers.length === 1
                ? `Falta entregar el pedido #${blockers[0]!.orderNumber}. Entregalo o cancelalo`
                : `Faltan entregar los pedidos ${blockers.map((o) => `#${o.orderNumber}`).join(', ')}. Entregalos o cancelalos`}{' '}
              antes de cerrar la mesa.
            </span>
          </p>
        ) : (
          <div className="mt-4 grid gap-1 rounded-lg bg-sunk px-3 py-2.5 text-sm">
            <p className="flex justify-between">
              <span className="text-mute">Pedidos entregados</span>
              <span className="tabular-nums">{served.length}</span>
            </p>
            <p className="flex justify-between text-base font-bold">
              <span>Total de la mesa</span>
              <span className="tabular-nums">{formatMoney(session.total)}</span>
            </p>
            {unpaid && (
              <p className="flex justify-between text-warn">
                <span>Sin cobrar</span>
                <span className="tabular-nums">{formatMoney(session.unpaidTotal)}</span>
              </p>
            )}
          </div>
        )}
        {blockers.length === 0 && canCharge && (
          <div className="mt-4 space-y-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-[14.5px] font-semibold">
              <input
                type="checkbox"
                checked={charge}
                onChange={(e) => setCharge(e.target.checked)}
                className="size-4 accent-[var(--acc)]"
              />
              Registrar cobro ahora
            </label>
            {charge && <PaymentMethodPicker value={method} onChange={setMethod} name="close-pay" />}
          </div>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{blockers.length > 0 ? 'Entendido' : 'Cancelar'}</Button>
          </DialogClose>
          {blockers.length === 0 && (
            <Button
              disabled={close.isPending}
              onClick={() =>
                // mutateAsync: al cerrar, la mesa queda libre y este diálogo se desmonta antes de
                // que corran los callbacks de mutate(); la promesa resuelve igual.
                void close.mutateAsync({ tableId: table.id, paymentMethod }).then(
                  () => {
                    toast.success(`Mesa ${table.label} cerrada`);
                    onOpenChange(false);
                    onClosed?.();
                  },
                  (e: unknown) => toast.error(errorMessage(e)),
                )
              }
            >
              {close.isPending && <Loader2 className="animate-spin" aria-hidden />}
              {paymentMethod ? 'Cobrar y cerrar' : 'Cerrar mesa'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Transferir toda la mesa o algunos pedidos a una mesa libre (panel lateral). */
export function TransferSheet({
  table,
  session,
  areas,
  open,
  onOpenChange,
  onTransferred,
}: {
  table: DiningTable;
  session: TableSessionDetail;
  areas: DiningArea[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTransferred?: (target: { id: string; label: string }) => void;
}) {
  const transfer = useTransfer();
  const [mode, setMode] = useState<'all' | 'some'>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [targetId, setTargetId] = useState<string | null>(null);
  const movable = session.orders.filter((o) => isTransferable(o.status));
  const tables = areas.flatMap((a) => a.tables.map((t) => ({ ...t, areaName: a.name })));
  const target = tables.find((t) => t.id === targetId);
  const ready = target && (mode === 'all' || picked.size > 0);

  const toggle = (id: string) =>
    setPicked((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = () => {
    if (!target) return;
    // mutateAsync: si se mueve toda la mesa, el origen queda libre y este panel se desmonta
    // antes de que corran los callbacks de mutate(); la promesa resuelve igual.
    void transfer
      .mutateAsync({
        tableId: table.id,
        targetTableId: target.id,
        ...(mode === 'some' ? { orderIds: [...picked] } : {}),
      })
      .then(
        () => {
          toast.success(
            mode === 'all'
              ? `Mesa ${table.label} transferida a mesa ${target.label}`
              : `${plural(picked.size, 'pedido')} a la mesa ${target.label}`,
          );
          onOpenChange(false);
          onTransferred?.(target);
        },
        (e: unknown) => toast.error(errorMessage(e)),
      );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={`Transferir mesa ${table.label}`}
        description="Solo a mesas libres."
        footer={
          <Button
            className="w-full"
            size="lg"
            disabled={!ready || transfer.isPending}
            onClick={submit}
          >
            {transfer.isPending && <Loader2 className="animate-spin" aria-hidden />}
            {target ? `Transferir a mesa ${target.label}` : 'Elegí la mesa de destino'}
          </Button>
        }
      >
        <div
          className="flex rounded-md bg-sunk p-0.5 text-sm"
          role="group"
          aria-label="Qué transferir"
        >
          {(
            [
              ['all', 'Toda la mesa'],
              ['some', 'Algunos pedidos'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                'grow rounded-[7px] px-3 py-1.5 font-medium text-mute',
                mode === value && 'bg-panel text-ink shadow-mise',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'some' && (
          <fieldset className="mt-4">
            <legend className="mb-1.5 text-[13px] font-medium">Pedidos</legend>
            {movable.length === 0 ? (
              <p className="text-sm text-mute">La mesa no tiene pedidos para mover.</p>
            ) : (
              <ul className="grid gap-1">
                {movable.map((o) => (
                  <li key={o.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-sunk">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--acc)]"
                        checked={picked.has(o.id)}
                        onChange={() => toggle(o.id)}
                      />
                      <b className="font-semibold">#{o.orderNumber}</b>
                      <StatusBadge status={o.status} />
                      <span className="ml-auto text-sm tabular-nums">{formatMoney(o.total)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
        )}

        <fieldset className="mt-5">
          <legend className="mb-1.5 text-[13px] font-medium">Mesa de destino</legend>
          {areas.map((area) => (
            <div key={area.id} className="mb-3">
              {areas.length > 1 && <p className="mb-1 text-xs text-mute">{area.name}</p>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(70px,1fr))] gap-1.5">
                {area.tables
                  .filter((t) => t.id !== table.id)
                  .map((t) => {
                    const free = t.status === 'AVAILABLE';
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!free}
                        aria-pressed={targetId === t.id}
                        aria-label={`Mesa ${t.label}${free ? '' : ', no disponible'}`}
                        onClick={() => setTargetId(t.id)}
                        className={cn(
                          'h-14 rounded-lg text-[15px] font-semibold disabled:opacity-35',
                          targetId === t.id
                            ? 'bg-ink text-panel'
                            : 'bg-panel shadow-[inset_0_0_0_1px_var(--line2)]',
                        )}
                      >
                        {t.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </fieldset>
      </SheetContent>
    </Dialog>
  );
}
