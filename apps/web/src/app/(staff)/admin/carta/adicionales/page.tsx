'use client';

import { modifierRuleLabel } from '@gastro/shared';
import { ListPlus, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RefreshButton } from '@/components/ui/refresh-button';
import { ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/ui/states';
import { useModifierGroups } from '@/lib/catalog';
import { formatMoney } from '@/lib/format';

export default function ModifierGroupsPage() {
  const { data: groups, isPending, error } = useModifierGroups();
  if (isPending) return <ListSkeleton />;
  if (error) return <ErrorBanner error={error} />;

  const newButton = (
    <Button asChild>
      <Link href="/admin/carta/adicionales/nuevo">
        <Plus aria-hidden />
        Nuevo grupo
      </Link>
    </Button>
  );

  if (groups.length === 0) {
    return (
      <EmptyState icon={ListPlus} title="Todavía no hay adicionales" action={newButton}>
        Un grupo junta opciones que el cliente elige, como &quot;Guarnición&quot; o
        &quot;Extras&quot;, con su regla y su recargo.
      </EmptyState>
    );
  }

  return (
    <section className="enter max-w-[860px]">
      <div className="mb-4 flex justify-end gap-2">
        <RefreshButton keys={[['catalog']]} />
        {newButton}
      </div>
      {/* Mobile: tarjetas; la tabla no entra en 375 px. */}
      <ul className="grid gap-2 sm:hidden">
        {groups.map((g) => (
          <li key={g.id} className="rounded-xl bg-panel p-4 shadow-mise">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <b className="block font-semibold">{g.name}</b>
                <span className="text-[13px] text-mute">
                  {modifierRuleLabel(g.minSelect, g.maxSelect)}
                </span>
              </div>
              <Button asChild variant="ghost" size="icon" className="-mt-1 -mr-1 size-9 shrink-0">
                <Link href={`/admin/carta/adicionales/${g.id}`} aria-label={`Editar ${g.name}`}>
                  <Pencil aria-hidden />
                </Link>
              </Button>
            </div>
            <p className="mt-2 text-sm text-mute">
              <Options group={g} />
            </p>
            <p className="mt-2 text-[13px] text-faint">
              Usado en {g.products.length} {g.products.length === 1 ? 'producto' : 'productos'}
            </p>
          </li>
        ))}
      </ul>
      <div className="relative hidden overflow-x-auto rounded-xl bg-panel shadow-mise sm:block">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-mute">
            <tr className="border-b">
              <th className="px-3 py-2.5 font-semibold">Grupo</th>
              <th className="px-3 py-2.5 font-semibold">Regla</th>
              <th className="px-3 py-2.5 font-semibold">Opciones</th>
              <th className="px-3 py-2.5 text-right font-semibold">Usado en</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.id} className="border-b last:border-b-0">
                <td className="px-3 py-2.5 font-semibold">{g.name}</td>
                <td className="px-3 py-2.5 whitespace-nowrap text-mute">
                  {modifierRuleLabel(g.minSelect, g.maxSelect)}
                </td>
                <td className="max-w-[280px] px-3 py-2.5 text-mute">
                  <Options group={g} />
                </td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {g.products.length} prod.
                </td>
                <td className="px-2 py-1.5 text-right">
                  <Button asChild variant="ghost" size="icon" className="size-9">
                    <Link href={`/admin/carta/adicionales/${g.id}`} aria-label={`Editar ${g.name}`}>
                      <Pencil aria-hidden />
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type Group = NonNullable<ReturnType<typeof useModifierGroups>['data']>[number];

function Options({ group }: { group: Group }) {
  return group.options.map((o, i) => (
    <span key={o.id}>
      {i > 0 && ', '}
      {o.name}
      {Number(o.priceDelta) > 0 && ` +${formatMoney(o.priceDelta)}`}
      {!o.isAvailable && (
        <Badge className="ml-1 text-[11px]" tone="plain">
          no disp.
        </Badge>
      )}
    </span>
  ));
}
