'use client';

import { type ProductSummary } from '@gastro/shared';
import { BookOpen, Pencil, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Thumb } from '@/components/menu/thumb';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorBanner, Loading, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import {
  useCategories,
  useProductAvailability,
  useProducts,
  useRestaurant,
  useUpdateRestaurant,
} from '@/lib/catalog';
import { useCurrentBranch } from '@/lib/branch';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function detail(p: ProductSummary): string {
  const parts: string[] = [];
  if (p.variantCount > 0) parts.push(`${p.variantCount} variantes`);
  if (p.modifierGroups.length > 0) parts.push(p.modifierGroups.map((g) => g.name).join(', '));
  if (parts.length === 0) parts.push('Sin opciones');
  return `${parts.join(', ')}, ${p.prepTimeMinutes} min`;
}

export default function ProductsPage() {
  const categories = useCategories();
  // La disponibilidad que se ve y se cambia acá es la de la sucursal actual, igual que en
  // Disponibilidad: las dos pantallas comparten la misma consulta.
  const branch = useCurrentBranch();
  const products = useProducts(branch?.id);
  const availability = useProductAvailability();
  const [query, setQuery] = useState('');
  const [onlyUnavailable, setOnlyUnavailable] = useState(false);
  const q = normalize(useDeferredValue(query).trim());

  const groups = useMemo(() => {
    const list = (products.data ?? []).filter(
      (p) => (!onlyUnavailable || !p.isAvailable) && normalize(p.name).includes(q),
    );
    return (categories.data ?? [])
      .map((c) => ({ category: c, items: list.filter((p) => p.categoryId === c.id) }))
      .filter((g) => g.items.length > 0);
  }, [products.data, categories.data, q, onlyUnavailable]);

  if (categories.isPending || products.isPending) return <Loading />;
  if (categories.error || products.error) {
    return <ErrorBanner error={categories.error ?? products.error} />;
  }

  if (categories.data.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Tu carta está vacía"
        action={
          <Button asChild>
            <Link href="/admin/carta/categorias">
              <Plus aria-hidden />
              Crear la primera categoría
            </Link>
          </Button>
        }
      >
        Empezá creando una categoría, por ejemplo &quot;Entradas&quot; o &quot;Pizzas&quot;.
      </EmptyState>
    );
  }

  const unavailableCount = products.data.filter((p) => !p.isAvailable).length;

  return (
    <section className="max-w-[900px]">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 sm:max-w-[320px]">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto"
            aria-label="Buscar producto"
            className="pl-9"
          />
        </label>
        <div
          className="order-last flex w-full rounded-md bg-sunk p-0.5 text-sm sm:order-none sm:w-auto"
          role="group"
          aria-label="Filtro"
        >
          {[
            [false, 'Todos'],
            [true, `No disponibles${unavailableCount ? ` (${unavailableCount})` : ''}`],
          ].map(([value, label]) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={onlyUnavailable === value}
              onClick={() => setOnlyUnavailable(value as boolean)}
              className={cn(
                'grow rounded-[7px] px-3 py-1.5 font-medium text-mute transition-colors sm:grow-0',
                onlyUnavailable === value && 'bg-panel text-ink shadow-mise',
              )}
            >
              {label as string}
            </button>
          ))}
        </div>
        {branch && (
          <p className="w-full text-xs text-mute sm:order-last">
            Los interruptores marcan la disponibilidad en {branch.name}.
          </p>
        )}
        <Button asChild className="ml-auto">
          <Link href="/admin/carta/productos/nuevo" aria-label="Nuevo producto">
            <Plus aria-hidden />
            <span>
              Nuevo<span className="hidden sm:inline"> producto</span>
            </span>
          </Link>
        </Button>
      </div>

      <HideUnavailableSetting />

      {groups.length === 0 ? (
        <EmptyState icon={Search} title={q ? `Nada con "${query}"` : 'No hay productos acá'}>
          {q
            ? 'Probá con otra palabra o creá el producto.'
            : 'Todos los productos están disponibles.'}
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-xl bg-panel shadow-mise">
          {groups.map(({ category, items }) => (
            <div key={category.id}>
              <h2 className="flex items-center gap-2 px-3 pt-4 pb-1.5 text-xs font-semibold tracking-wide text-mute uppercase">
                {category.name}
                <span className="font-normal">{items.length}</span>
                {!category.isActive && (
                  <span className="rounded bg-sunk px-1.5 py-0.5 font-normal normal-case">
                    oculta
                  </span>
                )}
              </h2>
              <ul>
                {items.map((p) => (
                  <li
                    key={p.id}
                    className="grid grid-cols-[44px_minmax(0,1fr)_auto_auto] items-center gap-3 border-b px-3 py-2.5 last:border-b-0 sm:grid-cols-[44px_minmax(0,1fr)_auto_auto_auto]"
                  >
                    <Thumb name={p.name} imageUrl={p.imageUrl} size={44} />
                    <span className="min-w-0">
                      <b
                        className={cn(
                          'block truncate font-semibold',
                          !p.isAvailable && 'text-mute',
                        )}
                      >
                        {p.name}
                      </b>
                      <span className="block truncate text-xs text-mute">{detail(p)}</span>
                      <span className="mt-0.5 block text-sm font-semibold sm:hidden">
                        {p.variantCount > 0 && (
                          <span className="font-normal text-mute">desde </span>
                        )}
                        {formatMoney(p.fromPrice)}
                      </span>
                    </span>
                    <span className="hidden text-sm font-semibold whitespace-nowrap sm:block">
                      {p.variantCount > 0 && <span className="font-normal text-mute">desde </span>}
                      {formatMoney(p.fromPrice)}
                    </span>
                    <Switch
                      checked={p.isAvailable}
                      aria-label={`Disponible: ${p.name}`}
                      onCheckedChange={(isAvailable) =>
                        availability.mutate(
                          { id: p.id, isAvailable, branchId: branch?.id },
                          {
                            onSuccess: () =>
                              toast.success(
                                `${p.name}: ${isAvailable ? 'disponible' : 'no disponible'}`,
                              ),
                            onError: (e) => toast.error(errorMessage(e)),
                          },
                        )
                      }
                    />
                    <Button asChild variant="ghost" size="icon" className="size-9">
                      <Link href={`/admin/carta/productos/${p.id}`} aria-label={`Editar ${p.name}`}>
                        <Pencil aria-hidden />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** RF-MNU-02: cómo ve el cliente los productos no disponibles. */
function HideUnavailableSetting() {
  const { data } = useRestaurant();
  const update = useUpdateRestaurant();
  if (!data) return null;
  return (
    <label className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-sunk px-3 py-2.5 text-sm">
      <span>
        <b className="font-semibold">Ocultar los no disponibles en la carta</b>
        <span className="block text-xs text-mute">
          Si está apagado, el cliente los ve deshabilitados.
        </span>
      </span>
      <Switch
        checked={data.hideUnavailableProducts}
        disabled={update.isPending}
        onCheckedChange={(hideUnavailableProducts) =>
          update.mutate(
            { hideUnavailableProducts },
            { onError: (e) => toast.error(errorMessage(e)) },
          )
        }
      />
    </label>
  );
}
