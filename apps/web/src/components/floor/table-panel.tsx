'use client';

import {
  type DiningArea,
  type DiningTable,
  type OrderSummary,
  Role,
  TableStatus,
  canAssignWaiter,
  canOperateTable,
  tableMenuPath,
} from '@gastro/shared';
import { ArrowLeftRight, Check, ChevronRight, Link2, Plus, UserRound, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { UnsentBadge } from '@/components/offline/unsent-badge';
import { StatusBadge } from '@/components/orders/status-badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ListSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage, savedMessage } from '@/components/ui/states';
import { useAssignWaiter, useCurrentSession, useSetTableStatus, useWaiters } from '@/lib/floor';
import { formatMoney, plural } from '@/lib/format';
import { useOnline } from '@/lib/connectivity';
import { useChangeStatus } from '@/lib/orders';
import { CloseTableDialog, type FloorUser, OpenTableDialog, TransferSheet } from './table-dialogs';
import { STATUS_LABEL, minutesSince } from './table-tile';

const ownership = (t: DiningTable) => ({
  status: t.status,
  assignedWaiterId: t.assignedWaiter?.id ?? null,
  sessionWaiterId: t.session?.waiter?.id ?? null,
});

export const isMine = (t: DiningTable, userId: string) =>
  t.assignedWaiter?.id === userId || t.session?.waiter?.id === userId;

/**
 * Panel de una mesa (DESIGN §12.4): libre, reservada u ocupada con sus pedidos y total. Lo usan
 * el plano en vivo (al costado) y `/salon/mesa/[id]` (en el celular).
 */
export function TablePanel({
  table,
  areas,
  branchId,
  user,
  now,
  onNavigate,
}: {
  table: DiningTable;
  areas: DiningArea[];
  branchId: string;
  user: FloorUser;
  now: number;
  /** Después de transferir o cerrar, a dónde mirar (el plano selecciona la mesa nueva). */
  onNavigate?: (tableId: string | null) => void;
}) {
  const [dialog, setDialog] = useState<'open' | 'close' | 'transfer' | null>(null);
  const occupied = table.status === TableStatus.OCCUPIED;
  const session = useCurrentSession(table.id, occupied);
  const setStatus = useSetTableStatus();
  const assign = useAssignWaiter();
  const online = useOnline();
  const canOperate = canOperateTable(user, ownership(table));
  const waiter = table.session?.waiter ?? table.assignedWaiter;
  const canTake =
    user.role === Role.WAITER &&
    !isMine(table, user.id) &&
    canAssignWaiter(user, ownership(table), user.id);

  const take = () =>
    assign.mutate(
      { tableId: table.id, waiterId: user.id },
      {
        onSuccess: () => toast.success(`Tomaste la mesa ${table.label}`),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  const reserve = (status: 'RESERVED' | 'AVAILABLE') =>
    setStatus.mutate(
      { tableId: table.id, status },
      {
        onSuccess: () =>
          toast.success(
            status === 'RESERVED' ? `Mesa ${table.label} reservada` : `Reserva quitada`,
          ),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  const copyQr = () =>
    void navigator.clipboard
      .writeText(new URL(tableMenuPath(table.qrToken), window.location.origin).toString())
      .then(() => toast.success('Link del QR copiado'))
      .catch(() => toast.error('No se pudo copiar el link.'));

  return (
    <div className="grid gap-4">
      <header>
        <div className="flex items-baseline gap-2">
          <h2 className="text-2xl font-semibold tracking-tight">Mesa {table.label}</h2>
          <span className="text-sm text-mute">{STATUS_LABEL[table.status]}</span>
        </div>
        <p className="text-sm text-mute">
          {occupied && table.session ? (
            <>
              {table.session.guests !== null && `${plural(table.session.guests, 'persona')}, `}
              abierta hace {minutesSince(table.session.openedAt, now)} min
            </>
          ) : (
            `Capacidad: ${plural(table.capacity, 'persona')}`
          )}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-sm">
          <UserRound className="size-4 text-mute" aria-hidden />
          {waiter ? waiter.fullName : <span className="text-mute">Sin mozo</span>}
          {waiter?.id === user.id && <span className="text-xs font-semibold text-acc">Vos</span>}
        </p>
      </header>

      {!canOperate && (
        <p className="rounded-lg bg-sunk px-3 py-2 text-sm text-mute">
          Esta mesa la atiende otro mozo. Si tenés que tomarla, pedíselo a caja.
        </p>
      )}

      {!online && canOperate && (
        <p className="rounded-lg bg-sunk px-3 py-2 text-sm text-mute">
          Abrir, reservar, transferir y cerrar la mesa necesitan conexión.
        </p>
      )}

      {occupied ? (
        session.isPending ? (
          <ListSkeleton rows={2} />
        ) : session.error ? (
          <ErrorBanner error={session.error} />
        ) : session.data ? (
          <>
            <SessionOrders orders={session.data.orders} canOperate={canOperate} />
            <p className="flex justify-between border-t pt-3 text-lg font-bold">
              <span>Total de la mesa</span>
              <span className="tabular-nums">{formatMoney(session.data.total)}</span>
            </p>
            {canOperate && (
              <div className="grid gap-2">
                <Button asChild size="lg">
                  <Link href={`/salon/mesa/${table.id}/nuevo`}>
                    <Plus aria-hidden />
                    Agregar pedido
                  </Link>
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    disabled={!online}
                    onClick={() => setDialog('transfer')}
                  >
                    <ArrowLeftRight aria-hidden />
                    Transferir
                  </Button>
                  <Button variant="secondary" disabled={!online} onClick={() => setDialog('close')}>
                    <X aria-hidden />
                    Cerrar mesa
                  </Button>
                </div>
              </div>
            )}
            <TransferSheet
              table={table}
              session={session.data}
              areas={areas}
              open={dialog === 'transfer'}
              onOpenChange={(o) => setDialog(o ? 'transfer' : null)}
              onTransferred={(target) => onNavigate?.(target.id)}
            />
            <CloseTableDialog
              table={table}
              session={session.data}
              open={dialog === 'close'}
              onOpenChange={(o) => setDialog(o ? 'close' : null)}
            />
          </>
        ) : null
      ) : (
        canOperate && (
          <div className="grid gap-2">
            <Button size="lg" disabled={!online} onClick={() => setDialog('open')}>
              {table.status === TableStatus.RESERVED ? 'Abrir mesa (llegaron)' : 'Abrir mesa'}
            </Button>
            {table.status === TableStatus.RESERVED ? (
              <Button
                variant="secondary"
                disabled={!online || setStatus.isPending}
                onClick={() => reserve('AVAILABLE')}
              >
                Quitar reserva
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled={!online || setStatus.isPending}
                onClick={() => reserve('RESERVED')}
              >
                Marcar reservada
              </Button>
            )}
            {table.status === TableStatus.AVAILABLE && (
              <p className="text-xs text-mute">
                Si un cliente pide por QR desde esta mesa, se abre sola.
              </p>
            )}
          </div>
        )
      )}

      {canTake && (
        <Button variant="outline" disabled={!online || assign.isPending} onClick={take}>
          Tomar esta mesa
        </Button>
      )}
      {user.role !== Role.WAITER && <AssignWaiter table={table} branchId={branchId} />}

      <Button variant="ghost" size="sm" className="justify-self-start px-0" onClick={copyQr}>
        <Link2 aria-hidden />
        Copiar link del QR
      </Button>

      <OpenTableDialog
        key={`${table.id}-${dialog === 'open'}`}
        table={table}
        branchId={branchId}
        user={user}
        open={dialog === 'open'}
        onOpenChange={(o) => setDialog(o ? 'open' : null)}
      />
    </div>
  );
}

function SessionOrders({ orders, canOperate }: { orders: OrderSummary[]; canOperate: boolean }) {
  const change = useChangeStatus();
  if (orders.length === 0) {
    return (
      <p className="rounded-lg bg-sunk px-3 py-4 text-center text-sm text-mute">
        Todavía no hay pedidos en esta mesa.
      </p>
    );
  }
  const act = (o: OrderSummary, status: 'CONFIRMED' | 'DELIVERED') =>
    change.mutate(
      { id: o.id, orderNumber: o.orderNumber, status },
      {
        onSuccess: (sent) =>
          toast.success(
            !sent
              ? savedMessage(o.orderNumber)
              : status === 'DELIVERED'
                ? `Pedido #${o.orderNumber} entregado`
                : `Pedido #${o.orderNumber} confirmado`,
          ),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  return (
    <ul className="grid gap-2" aria-label="Pedidos de la mesa">
      {orders.map((o) => (
        <li key={o.id} className="rounded-xl bg-panel p-3 shadow-mise">
          <div className="flex items-center gap-2">
            <b className="font-semibold">#{o.orderNumber}</b>
            <StatusBadge status={o.status} />
            <UnsentBadge orderId={o.id} />
            <span className="ml-auto text-sm tabular-nums">{formatMoney(o.total)}</span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-sm text-mute">
            <span>{plural(o.itemCount, 'producto')}</span>
            {o.source === 'QR' && <span>pedido por QR</span>}
            <Link
              href={`/pedidos/${o.id}`}
              className="ml-auto flex items-center text-xs font-medium text-ink hover:underline"
            >
              Ver detalle
              <ChevronRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          {canOperate && o.status === 'PENDING' && (
            <Button
              size="sm"
              variant="secondary"
              className="mt-2 w-full"
              disabled={change.isPending}
              onClick={() => act(o, 'CONFIRMED')}
            >
              Confirmar pedido
            </Button>
          )}
          {o.status === 'READY' && (
            <Button
              size="sm"
              className="mt-2 w-full"
              disabled={change.isPending}
              onClick={() => act(o, 'DELIVERED')}
            >
              <Check aria-hidden />
              Marcar entregado
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function AssignWaiter({ table, branchId }: { table: DiningTable; branchId: string }) {
  const waiters = useWaiters(branchId);
  const assign = useAssignWaiter();
  const online = useOnline();
  const current = table.session?.waiter?.id ?? table.assignedWaiter?.id ?? '';
  return (
    <div>
      <Label htmlFor={`waiter-${table.id}`}>Asignar mozo</Label>
      <select
        id={`waiter-${table.id}`}
        value={current}
        disabled={!online || assign.isPending}
        onChange={(e) =>
          assign.mutate(
            { tableId: table.id, waiterId: e.target.value || null },
            {
              onSuccess: () => toast.success('Mozo asignado'),
              onError: (err) => toast.error(errorMessage(err)),
            },
          )
        }
        className="block min-h-10 w-full rounded-md bg-panel px-3 py-2 text-base shadow-[inset_0_0_0_1px_var(--line2)] md:text-[14.5px]"
      >
        <option value="">Sin mozo</option>
        {(waiters.data ?? []).map((w) => (
          <option key={w.id} value={w.id}>
            {w.fullName}
          </option>
        ))}
      </select>
    </div>
  );
}
