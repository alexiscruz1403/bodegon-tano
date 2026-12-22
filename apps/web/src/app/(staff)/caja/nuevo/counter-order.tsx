'use client';

import { type OrderItemIssue, type OrderType, customerNameSchema } from '@gastro/shared';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { priceLines } from '@/components/cart/cart-sheet';
import { DraftLineList } from '@/components/orders/draft-line-list';
import { toItemInputs, useDraftLines } from '@/components/orders/draft-lines';
import { ProductPicker } from '@/components/orders/product-picker';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { MenuSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';
import { ApiRequestError } from '@/lib/api-client';
import { useOnline } from '@/lib/connectivity';
import { useAreas } from '@/lib/floor';
import { formatCents } from '@/lib/format';
import { useCreateStaffOrder, useStaffMenu } from '@/lib/orders';
import { useCurrentBranch } from '@/lib/branch';
import { useSession } from '@/lib/session';
import { loadTicket, saveTicket, ticketKey } from '@/lib/ticket-draft';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';
import { cartTotals } from '@/stores/cart-store';

const TYPES: { value: OrderType; label: string }[] = [
  { value: 'DINE_IN', label: 'En el salón' },
  { value: 'TAKEAWAY', label: 'Para llevar' },
];

interface Props {
  table?: { id: string; label: string };
  backHref?: string;
}

/**
 * Pedido de mostrador o de salón cargado por el personal: nace confirmado (RF-ORD-02). Con
 * `table`, la mesa viene fija (el mozo carga desde `/salon/mesa/[id]/nuevo`) y al terminar vuelve
 * a `backHref`.
 */
export function CounterOrder(props: Props = {}) {
  const { data: user } = useSession();
  const branchId = useCurrentBranch()?.id;
  if (!user || !branchId) return <MenuSkeleton />;
  const key = ticketKey(user.id, branchId, props.table?.id);
  return <Ticket key={key} draftKey={key} branchId={branchId} {...props} />;
}

function Ticket({
  table,
  backHref = '/caja',
  branchId,
  draftKey,
}: Props & { branchId: string; draftKey: string }) {
  const online = useOnline();
  const menu = useStaffMenu(branchId);
  const areas = useAreas(branchId);
  const create = useCreateStaffOrder(branchId);
  const router = useRouter();
  const ids = useId();

  // Lo que quedó a medio cargar en este dispositivo.
  const [saved] = useState(() => loadTicket(draftKey));
  const draft = useDraftLines(saved?.lines);
  const [type, setType] = useState<OrderType>(table ? 'DINE_IN' : (saved?.type ?? 'TAKEAWAY'));
  const [tableId, setTableId] = useState(table?.id ?? saved?.tableId ?? '');
  const [customerName, setCustomerName] = useState(saved?.customerName ?? '');
  const [notes, setNotes] = useState(saved?.notes ?? '');
  const [tried, setTried] = useState(false);
  const [rejected, setRejected] = useState<Set<string>>(new Set());

  const products = useMemo(
    () =>
      new Map(
        (menu.data?.categories ?? []).flatMap((c) => c.products.map((p) => [p.id, p] as const)),
      ),
    [menu.data],
  );
  const priced = priceLines(draft.lines, products);
  const invalid = new Set([
    ...priced.filter((l) => !l.ok).map((l) => l.key),
    ...[...rejected].filter((k) => draft.lines.some((l) => l.key === k)),
  ]);
  const { subtotalCents } = cartTotals(priced);
  const tables = (areas.data ?? []).flatMap((a) =>
    a.tables.map((t) => ({ ...t, areaName: a.name })),
  );

  const nameError =
    type === 'TAKEAWAY' && customerName.trim()
      ? customerNameSchema.safeParse(customerName).error?.issues[0]?.message
      : undefined;
  const tableError = type === 'DINE_IN' && !tableId ? 'Elegí una mesa.' : undefined;

  const submit = () => {
    setTried(true);
    if (!online) return;
    if (tableError || nameError || draft.lines.length === 0 || invalid.size > 0) return;
    create.mutate(
      {
        type,
        tableId: type === 'DINE_IN' ? tableId : null,
        customerName: type === 'TAKEAWAY' ? customerName.trim() || null : null,
        notes: notes.trim() || null,
        items: toItemInputs(draft.lines),
      },
      {
        onSuccess: (order) => {
          toast.success(`Pedido #${order.orderNumber} enviado a cocina`);
          router.push(table ? backHref : `/caja?pedido=${order.id}`);
        },
        onError: (e) => {
          const details = e instanceof ApiRequestError ? e.body.details : undefined;
          if (Array.isArray(details)) {
            setRejected(
              new Set(
                (details as OrderItemIssue[]).flatMap((i) => draft.lines[i.index]?.key ?? []),
              ),
            );
          }
          toast.error(errorMessage(e));
        },
      },
    );
  };

  const dirty =
    !create.isSuccess &&
    (draft.lines.length > 0 || customerName.trim() !== '' || notes.trim() !== '');
  const { lines } = draft;
  useEffect(() => {
    saveTicket(draftKey, dirty ? { type, tableId, customerName, notes, lines } : null);
  }, [draftKey, dirty, type, tableId, customerName, notes, lines]);

  // Sin "Guardar": guardar sería mandar el pedido a cocina.
  useUnsavedGuard({
    dirty,
    onDiscard: () => {
      draft.reset();
      setCustomerName('');
      setNotes('');
    },
    description: 'El pedido no se envió a cocina.',
  });

  if (menu.isPending) return <MenuSkeleton />;
  if (menu.isError) return <ErrorBanner error={menu.error} />;

  return (
    <section className="enter pb-20 lg:pb-0">
      <div className="mb-5 flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild>
          <Link
            href={backHref}
            aria-label={table ? `Volver a la mesa ${table.label}` : 'Volver a caja'}
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
        </Button>
        <h1 className="text-2xl tracking-tight sm:text-3xl">
          {table ? `Pedido para la mesa ${table.label}` : 'Nuevo pedido'}
        </h1>
        <span className="rounded-full bg-info/14 px-2 py-0.5 text-xs font-semibold text-info">
          Nace confirmado
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
        <div className="min-w-0 rounded-xl bg-panel p-4 shadow-mise">
          <ProductPicker menu={menu.data} onAdd={(line) => draft.add(line)} />
        </div>

        <aside
          id="ticket"
          className="scroll-mt-16 rounded-xl bg-panel p-5 shadow-mise lg:sticky lg:top-[calc(16px+var(--banner-h))] lg:self-start"
        >
          {!table && (
            <SegmentedControl
              label="Tipo de pedido"
              itemClassName="grow"
              value={type}
              onChange={setType}
              options={TYPES}
            />
          )}

          <div className={cn(!table && 'mt-4')}>
            {table ? null : type === 'DINE_IN' ? (
              <>
                <Label htmlFor={`${ids}-table`}>Mesa</Label>
                <select
                  id={`${ids}-table`}
                  value={tableId}
                  onChange={(e) => setTableId(e.target.value)}
                  aria-invalid={tried && Boolean(tableError)}
                  className="block min-h-10 w-full rounded-md bg-panel px-3 py-2 text-base shadow-[inset_0_0_0_1px_var(--line2)] focus:shadow-[inset_0_0_0_1px_var(--acc)] focus:outline-none aria-invalid:shadow-[inset_0_0_0_1px_var(--bad)] md:text-[14.5px]"
                >
                  <option value="">Elegí una mesa</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      Mesa {t.label}
                      {areas.data && areas.data.length > 1 ? ` (${t.areaName})` : ''}
                    </option>
                  ))}
                </select>
                <FieldError message={tried ? tableError : undefined} />
              </>
            ) : (
              <>
                <Label htmlFor={`${ids}-name`}>
                  Nombre <span className="font-normal text-mute">Opcional</span>
                </Label>
                <Input
                  id={`${ids}-name`}
                  value={customerName}
                  maxLength={80}
                  onChange={(e) => setCustomerName(e.target.value)}
                  aria-invalid={Boolean(nameError)}
                />
                <FieldError message={nameError} />
              </>
            )}
          </div>

          <div className="mt-4">
            {draft.lines.length === 0 ? (
              <p className="grid place-items-center py-8 text-center text-sm text-mute">
                <ShoppingBag className="mb-2 size-5" aria-hidden />
                Tocá un producto para agregarlo.
              </p>
            ) : (
              <DraftLineList lines={priced} onQuantity={draft.setQuantity} invalid={invalid} />
            )}
          </div>

          <div className="mt-4">
            <Label htmlFor={`${ids}-notes`}>
              Nota para cocina <span className="font-normal text-mute">Opcional</span>
            </Label>
            <Textarea
              id={`${ids}-notes`}
              rows={2}
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <p className="mt-4 flex justify-between text-lg font-bold">
            <span>Total</span>
            <span>{formatCents(subtotalCents)}</span>
          </p>
          <Button
            size="lg"
            className="mt-3 w-full"
            disabled={draft.lines.length === 0 || invalid.size > 0 || create.isPending || !online}
            onClick={submit}
          >
            {create.isPending ? 'Enviando…' : online ? 'Enviar a cocina' : 'Esperando conexión'}
          </Button>
          {!online && (
            <p className="mt-2 text-center text-[13px] text-mute">
              El ticket queda guardado en este dispositivo.
            </p>
          )}
        </aside>
      </div>

      {/* Mobile: el ticket queda debajo de la carta; esta barra muestra el total y lleva a él. */}
      {draft.lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-panel/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
          <a
            href="#ticket"
            className="flex min-h-12 items-center justify-between rounded-lg bg-acc px-4 font-semibold text-on-acc"
          >
            <span>Ver ticket ({draft.lines.reduce((n, l) => n + l.quantity, 0)})</span>
            <span className="tabular-nums">{formatCents(subtotalCents)}</span>
          </a>
        </div>
      )}
    </section>
  );
}
