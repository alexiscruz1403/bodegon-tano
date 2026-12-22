'use client';

import { Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { RefreshButton } from '@/components/ui/refresh-button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner, errorMessage } from '@/components/ui/states';
import { Switch } from '@/components/ui/switch';
import {
  useCategories,
  useModifierGroups,
  useOptionAvailability,
  useProductAvailability,
  useProducts,
} from '@/lib/catalog';
import { useCurrentBranch } from '@/lib/branch';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Solo interruptores: caja y cocina marcan lo que se acabó. Precios y textos son del admin. */
export function Availability() {
  const branch = useCurrentBranch();
  const categories = useCategories();
  const products = useProducts(branch?.id);
  const groups = useModifierGroups();
  const productToggle = useProductAvailability();
  const optionToggle = useOptionAvailability();
  const [query, setQuery] = useState('');
  const q = norm(useDeferredValue(query).trim());

  const loading = (
    <section className="max-w-[620px]">
      <h1 className="mb-4 text-3xl tracking-tight">Disponibilidad</h1>
      <ListSkeleton rows={8} />
    </section>
  );
  if (categories.isPending || products.isPending || groups.isPending) return loading;
  const error = categories.error ?? products.error ?? groups.error;
  if (error) return <ErrorBanner error={error} />;
  if (!categories.data || !products.data || !groups.data) return loading;

  const categoryName = new Map(categories.data.map((c) => [c.id, c.name]));
  const visibleProducts = products.data.filter((p) => norm(p.name).includes(q));
  const options = groups.data
    .flatMap((g) => g.options.map((o) => ({ ...o, group: g.name })))
    .filter((o) => norm(o.name).includes(q) || norm(o.group).includes(q));

  return (
    <section className="enter max-w-[620px]">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl tracking-tight">Disponibilidad</h1>
          <p className="text-sm text-mute">
            Un toque y se refleja en la carta pública. {branch && `Sucursal ${branch.name}.`}
          </p>
        </div>
        <RefreshButton keys={[['catalog']]} />
      </header>
      <label className="relative mb-2 block max-w-[300px]">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
          aria-hidden
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar"
          aria-label="Buscar producto o adicional"
          className="pl-9"
        />
      </label>

      <h2 className="px-1 pt-4 pb-1 text-xs font-semibold tracking-wide text-mute uppercase">
        Productos
      </h2>
      <ul>
        {visibleProducts.map((p) => (
          <li key={p.id}>
            <label className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b px-1 py-3">
              <span>
                <b className="block font-semibold">{p.name}</b>
                <small className="text-[12.5px] text-mute">
                  {p.isAvailable ? categoryName.get(p.categoryId) : 'No disponible'}
                </small>
              </span>
              <Switch
                checked={p.isAvailable}
                aria-label={`Disponible: ${p.name}`}
                onCheckedChange={(isAvailable) =>
                  productToggle.mutate(
                    { id: p.id, isAvailable, branchId: branch?.id },
                    {
                      onSuccess: () =>
                        toast.success(`${p.name}: ${isAvailable ? 'disponible' : 'no disponible'}`),
                      onError: (e) => toast.error(errorMessage(e)),
                    },
                  )
                }
              />
            </label>
          </li>
        ))}
      </ul>

      {options.length > 0 && (
        <>
          <h2 className="px-1 pt-6 pb-1 text-xs font-semibold tracking-wide text-mute uppercase">
            Adicionales
          </h2>
          <ul>
            {options.map((o) => (
              <li key={o.id}>
                <label className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b px-1 py-3">
                  <span>
                    <b className="block font-semibold">{o.name}</b>
                    <small className="text-[12.5px] text-mute">
                      {o.group}
                      {!o.isAvailable && ', no disponible'}
                    </small>
                  </span>
                  <Switch
                    checked={o.isAvailable}
                    aria-label={`Disponible: ${o.name}`}
                    onCheckedChange={(isAvailable) =>
                      optionToggle.mutate(
                        { id: o.id, isAvailable },
                        {
                          onSuccess: () =>
                            toast.success(
                              `${o.name}: ${isAvailable ? 'disponible' : 'no disponible'}`,
                            ),
                          onError: (e) => toast.error(errorMessage(e)),
                        },
                      )
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 text-xs text-mute">
        Los productos se marcan solo en esta sucursal. Los adicionales valen para todas.
      </p>
    </section>
  );
}
