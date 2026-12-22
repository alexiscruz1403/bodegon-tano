'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type OrderItemIssue,
  type PublicMenu,
  customerNameSchema,
  customerPhoneSchema,
  nextOpeningLabel,
} from '@gastro/shared';
import {
  ArrowLeft,
  CircleAlert,
  LoaderCircle,
  ShoppingBag,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { type Resolver, useForm } from 'react-hook-form';
import { z } from 'zod';
import { priceLines } from '@/components/cart/cart-sheet';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormSkeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';
import { ApiRequestError } from '@/lib/api-client';
import { useOnline } from '@/lib/connectivity';
import { formatCents } from '@/lib/format';
import { usePlaceOrder } from '@/lib/orders';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';
import { cartTotals, selectCart, useCart, useCartHydrated } from '@/stores/cart-store';

const notes = z.string().trim().max(200, 'Como máximo 200 caracteres.');
const tableSchema = z.object({ notes });
const takeawaySchema = z.object({
  customerName: customerNameSchema,
  customerPhone: customerPhoneSchema,
  notes,
});
type FormValues = { customerName?: string; customerPhone?: string; notes: string };

export function CheckoutSkeleton() {
  return (
    <main className="mx-auto min-h-dvh max-w-[560px] bg-panel px-[18px] pt-5 pb-10 sm:my-6 sm:min-h-0 sm:rounded-3xl sm:shadow-mise">
      <FormSkeleton fields={3} />
    </main>
  );
}

export function CheckoutForm({ menu }: { menu: PublicMenu }) {
  // El carrito vive en localStorage: el formulario se arma recién con él cargado.
  return useCartHydrated() ? <Checkout menu={menu} /> : <CheckoutSkeleton />;
}

function Checkout({ menu }: { menu: PublicMenu }) {
  const branchId = menu.branch.id;
  const router = useRouter();
  const cart = useCart(selectCart(branchId));
  const clear = useCart((s) => s.clear);
  const place = usePlaceOrder();
  const online = useOnline();
  /** Líneas que el servidor rechazó (sin stock, cambió la carta): se muestran tachadas. */
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  /** Pedido ya creado: el carrito se vacía, pero mostramos la transición y no "pedido vacío". */
  const [placed, setPlaced] = useState(false);

  const products = useMemo(
    () => new Map(menu.categories.flatMap((c) => c.products.map((p) => [p.id, p] as const))),
    [menu],
  );
  const lines = useMemo(
    () =>
      priceLines(cart.lines, products).map((l) => (rejected.has(l.key) ? { ...l, ok: false } : l)),
    [cart.lines, products, rejected],
  );
  const valid = lines.filter((l) => l.ok);
  const { subtotalCents } = cartTotals(valid);
  const table = cart.table;
  const menuHref = table ? `/m/${table.qrToken}` : `/r/${menu.restaurant.slug}/${menu.branch.slug}`;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(table ? tableSchema : takeawaySchema) as Resolver<FormValues>,
    mode: 'onTouched',
    defaultValues: { customerName: '', customerPhone: '', notes: '' },
  });

  // El carrito ya queda guardado en el navegador: se avisa solo por los datos escritos acá.
  useUnsavedGuard({
    dirty: isDirty && !placed,
    onDiscard: () => reset(),
    description: 'El pedido no se envió y vas a tener que volver a escribir tus datos.',
  });

  const submit = handleSubmit((values) => {
    if (!online) return;
    place.mutate(
      {
        branchId,
        type: table ? 'DINE_IN' : 'TAKEAWAY',
        qrToken: table?.qrToken ?? null,
        customerName: table ? null : values.customerName,
        customerPhone: table ? null : values.customerPhone,
        notes: values.notes || null,
        items: valid.map((l) => ({
          productId: l.productId,
          variantId: l.variantId,
          modifierOptionIds: l.modifierOptionIds,
          quantity: l.quantity,
          notes: l.notes || null,
        })),
      },
      {
        onSuccess: (order) => {
          setPlaced(true);
          router.replace(`/pedido/${order.trackingToken}`);
          clear(branchId);
        },
        onError: (error) => {
          const issues = error instanceof ApiRequestError ? error.body.details : undefined;
          if (error instanceof ApiRequestError && error.status === 409 && Array.isArray(issues)) {
            const keys = new Set(rejected);
            for (const i of issues as OrderItemIssue[]) {
              const line = valid[i.index];
              if (line) keys.add(line.key);
            }
            setRejected(keys);
          }
        },
      },
    );
  });

  const removedCount = lines.length - valid.length;
  const closedError =
    place.error instanceof ApiRequestError &&
    (place.error.body.details as { code?: string } | undefined)?.code === 'BRANCH_CLOSED';
  const closed = !menu.branch.isOpen || closedError;

  return (
    <main className="mx-auto min-h-dvh max-w-[560px] bg-panel pb-10 sm:my-6 sm:min-h-0 sm:rounded-3xl sm:shadow-mise">
      <header className="flex items-center gap-2 px-3 pt-4 pb-2">
        <Button variant="ghost" size="icon" asChild>
          <Link href={menuHref} aria-label="Volver a la carta">
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-xl leading-tight">Confirmar pedido</h1>
          <p className="truncate text-[13px] text-mute">
            {menu.restaurant.name}, {menu.branch.name}
          </p>
        </div>
      </header>

      {placed ? (
        <div role="status" className="grid place-items-center px-6 py-20 text-center text-mute">
          <LoaderCircle className="mb-2 size-6 animate-spin text-acc" aria-hidden />
          <p className="font-semibold text-ink">¡Pedido enviado!</p>
          <p className="mt-1 text-sm">Abriendo el seguimiento…</p>
        </div>
      ) : lines.length === 0 ? (
        <div className="grid place-items-center px-6 py-20 text-center text-mute">
          <ShoppingBag className="mb-2 size-6" aria-hidden />
          <p>Tu pedido está vacío.</p>
          <Button className="mt-4" asChild>
            <Link href={menuHref}>Ver la carta</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5 px-[18px] pt-2">
          {table ? (
            <section className="flex items-center gap-3 rounded-xl bg-sunk p-3.5">
              <span className="grid size-10 place-items-center rounded-lg bg-panel">
                <UtensilsCrossed className="size-5" aria-hidden />
              </span>
              <span>
                <b className="block">Mesa {table.label}</b>
                <span className="text-[13px] text-mute">Te lo llevamos a la mesa.</span>
              </span>
            </section>
          ) : (
            <section className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl bg-sunk p-3.5">
                <span className="grid size-10 place-items-center rounded-lg bg-panel">
                  <Store className="size-5" aria-hidden />
                </span>
                <span>
                  <b className="block">Retiro en el local</b>
                  <span className="text-[13px] text-mute">
                    {menu.branch.address ?? menu.branch.name}
                  </span>
                </span>
              </div>
              <div>
                <Label htmlFor="customerName">Nombre</Label>
                <Input
                  id="customerName"
                  autoComplete="given-name"
                  aria-invalid={Boolean(errors.customerName)}
                  aria-describedby="customerName-error"
                  {...register('customerName')}
                />
                <FieldError id="customerName-error" message={errors.customerName?.message} />
              </div>
              <div>
                <Label htmlFor="customerPhone">Teléfono</Label>
                <Input
                  id="customerPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  aria-invalid={Boolean(errors.customerPhone)}
                  aria-describedby="customerPhone-error customerPhone-help"
                  {...register('customerPhone')}
                />
                <FieldError id="customerPhone-error" message={errors.customerPhone?.message} />
                <p id="customerPhone-help" className="mt-1.5 text-[12.5px] text-mute">
                  Solo lo usamos si hay algún problema con tu pedido.
                </p>
              </div>
            </section>
          )}

          <div>
            <Label htmlFor="notes">
              Nota para el local <span className="font-normal text-mute">Opcional</span>
            </Label>
            <Textarea
              id="notes"
              rows={2}
              maxLength={200}
              placeholder="Ej.: traer los cubiertos"
              aria-invalid={Boolean(errors.notes)}
              {...register('notes')}
            />
            <FieldError message={errors.notes?.message} />
          </div>

          {removedCount > 0 && (
            <div
              role="alert"
              className="flex gap-2 rounded-md bg-warn/12 px-3 py-2.5 text-sm text-warn"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {removedCount === 1
                ? 'Un producto ya no está disponible y no se va a incluir.'
                : `${removedCount} productos ya no están disponibles y no se van a incluir.`}
            </div>
          )}

          <section aria-labelledby="summary-h">
            <h2 id="summary-h" className="mb-1 text-[13px] font-semibold text-mute">
              Resumen
            </h2>
            <ul>
              {lines.map((l) => (
                <li
                  key={l.key}
                  className={cn(
                    'grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b py-2.5 text-[14.5px]',
                    !l.ok && 'text-mute line-through',
                  )}
                >
                  <span className="min-w-0">
                    <span className="font-semibold">
                      {l.quantity > 1 && `${l.quantity}× `}
                      {l.name}
                    </span>
                    {(l.variantName || l.modifierNames.length > 0) && (
                      <span className="block text-[13px] text-mute">
                        {[l.variantName, ...l.modifierNames].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </span>
                  <span>{l.ok ? formatCents(l.unitPriceCents * l.quantity) : 'Sin stock'}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between pt-3 text-[17px] font-bold">
              <span>Total</span>
              <span>{formatCents(subtotalCents)}</span>
            </div>
            <p className="mt-1 text-[13px] text-mute">Se paga en el local.</p>
          </section>

          {closed && (
            <p
              role="alert"
              className="flex gap-2 rounded-md bg-bad/10 px-3 py-2.5 text-sm text-bad"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {closedError
                ? errorMessage(place.error)
                : menu.branch.nextOpening
                  ? `El local está cerrado. Abre ${nextOpeningLabel(menu.branch.nextOpening)}.`
                  : 'El local está cerrado en este momento.'}
            </p>
          )}
          {place.isError &&
            !closedError &&
            !(place.error instanceof ApiRequestError && place.error.status === 409) && (
              <p role="alert" className="text-sm text-bad">
                {errorMessage(place.error)}
              </p>
            )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={valid.length === 0 || place.isPending || closed || !online}
          >
            {place.isPending
              ? 'Enviando…'
              : !online
                ? 'Esperando conexión'
                : table
                  ? 'Enviar pedido a la cocina'
                  : 'Hacer el pedido'}
          </Button>
        </form>
      )}
    </main>
  );
}
