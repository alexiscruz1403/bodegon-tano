'use client';

import { type DiningTable, Role, TableStatus } from '@gastro/shared';
import { Check, ChevronRight, LayoutGrid, MousePointerClick } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FloorCanvas, contentSize } from '@/components/floor/floor-canvas';
import { FloorLegend } from '@/components/floor/floor-legend';
import { TablePanel, isMine } from '@/components/floor/table-panel';
import {
  STATUS_LABEL,
  TableTile,
  minutesSince,
  tableAriaLabel,
} from '@/components/floor/table-tile';
import { LiveIndicator } from '@/components/ui/live-indicator';
import { RefreshButton } from '@/components/ui/refresh-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { FloorSkeleton, ListSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/ui/states';
import { useAreas } from '@/lib/floor';
import { plural } from '@/lib/format';
import { useCurrentBranch } from '@/lib/branch';
import { useSession } from '@/lib/session';
import { useOfflineTables } from '@/lib/offline-pages';
import { useNow } from '@/lib/use-now';
import { cn } from '@/lib/utils';

/** Lo urgente primero: listo para llevar, por confirmar, ocupadas, el resto. */
function urgency(t: DiningTable): number {
  if (t.session?.readyCount) return 0;
  if (t.session?.pendingCount) return 1;
  if (t.status === TableStatus.OCCUPIED) return 2;
  if (t.status === TableStatus.RESERVED) return 3;
  return 4;
}

/** Plano en vivo del salón con el panel de la mesa elegida (DESIGN §12.4). */
export function SalonView() {
  const { data: user } = useSession();
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id, { live: true });
  const now = useNow(30_000);
  useOfflineTables(areas.data);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [onlyMine, setOnlyMine] = useState(user?.role === Role.WAITER);

  if (!user || !branch || areas.isPending) {
    return (
      <section>
        <h1 className="mb-4 text-3xl tracking-tight">Salón</h1>
        <div className="min-[901px]:hidden">
          <ListSkeleton rows={6} avatar />
        </div>
        <FloorSkeleton className="hidden min-[901px]:block" />
      </section>
    );
  }
  if (areas.error) return <ErrorBanner error={areas.error} />;
  if (areas.data.length === 0) {
    return (
      <EmptyState icon={LayoutGrid} title="Todavía no hay salones">
        {user.role === Role.ADMIN
          ? 'Creá un salón y ubicá sus mesas desde Salones y mesas.'
          : 'Pedile a administración que cargue los salones y las mesas.'}
      </EmptyState>
    );
  }

  const area = areas.data.find((a) => a.id === areaId) ?? areas.data[0]!;
  const allTables = areas.data.flatMap((a) => a.tables);
  const selected = allTables.find((t) => t.id === selectedId) ?? null;
  const floorUser = { id: user.id, role: user.role };
  const isWaiter = user.role === Role.WAITER;
  const size = contentSize(area.tables);
  const select = (id: string | null) => {
    setSelectedId(id);
    const owner = id ? areas.data.find((a) => a.tables.some((t) => t.id === id)) : null;
    if (owner) setAreaId(owner.id);
  };

  const listed = allTables
    .filter((t) => !onlyMine || isMine(t, user.id))
    .sort(
      (a, b) => urgency(a) - urgency(b) || a.label.localeCompare(b.label, 'es', { numeric: true }),
    );

  return (
    <section>
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl tracking-tight">Salón</h1>
        <LiveIndicator />
        <span className="grow" />
        {isWaiter && (
          <SegmentedControl
            label="Qué mesas ver"
            value={onlyMine ? 'mine' : 'all'}
            onChange={(v) => setOnlyMine(v === 'mine')}
            options={[
              { value: 'all', label: 'Todas' },
              { value: 'mine', label: 'Mis mesas' },
            ]}
          />
        )}
        <RefreshButton keys={[['floor'], ['orders']]} />
      </header>

      {/* Celular: lista con lo urgente arriba; cada mesa abre su pantalla. */}
      <div className="enter min-[901px]:hidden">
        {listed.length === 0 ? (
          <p className="rounded-xl bg-sunk px-4 py-6 text-center text-sm text-mute">
            No tenés mesas asignadas. Tocá &quot;Todas&quot; para tomar una libre.
          </p>
        ) : (
          <ul className="grid gap-2" aria-label={onlyMine ? 'Mis mesas' : 'Mesas'}>
            {listed.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/salon/mesa/${t.id}`}
                  className="flex items-center gap-3 rounded-xl bg-panel p-2.5 shadow-mise"
                >
                  <span
                    className={cn(
                      'grid size-13 shrink-0 place-items-center rounded-lg text-lg font-semibold',
                      t.status === TableStatus.OCCUPIED ? 'bg-ink text-panel' : 'bg-sunk',
                      t.status === TableStatus.RESERVED && 'shadow-[inset_0_0_0_2px_var(--warn)]',
                    )}
                  >
                    {t.label}
                  </span>
                  <span className="grid min-w-0 grow">
                    <span className="font-semibold capitalize">{STATUS_LABEL[t.status]}</span>
                    <span className="truncate text-xs text-mute">
                      {t.session
                        ? [
                            t.session.guests !== null && plural(t.session.guests, 'persona'),
                            `hace ${minutesSince(t.session.openedAt, now)} min`,
                          ]
                            .filter(Boolean)
                            .join(', ')
                        : plural(t.capacity, 'lugar', 'lugares')}
                    </span>
                  </span>
                  {t.session?.readyCount ? (
                    <span className="flex items-center gap-1 rounded-full bg-ok/15 px-2 py-0.5 text-xs font-semibold text-ok">
                      <Check className="size-3" aria-hidden />
                      Listo
                    </span>
                  ) : t.session?.pendingCount ? (
                    <span className="rounded-full bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">
                      {t.session.pendingCount} por confirmar
                    </span>
                  ) : null}
                  <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Escritorio y tablet: plano + panel de la mesa. */}
      <div className="enter hidden gap-5 min-[901px]:grid min-[901px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {areas.data.length > 1 && (
            <nav aria-label="Salones" className="mb-3 flex flex-wrap gap-1">
              {areas.data.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={a.id === area.id}
                  onClick={() => setAreaId(a.id)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-[13px] font-semibold',
                    a.id === area.id ? 'bg-ink text-panel' : 'text-mute hover:bg-sunk',
                  )}
                >
                  {a.name}
                </button>
              ))}
            </nav>
          )}
          <FloorCanvas
            fit
            width={size.width}
            height={size.height}
            onBackgroundClick={() => setSelectedId(null)}
          >
            {area.tables.map((t) => {
              const mine = isMine(t, user.id);
              return (
                <TableTile
                  key={t.id}
                  table={t}
                  mine={mine}
                  now={now}
                  selected={t.id === selectedId}
                  aria-pressed={t.id === selectedId}
                  aria-label={tableAriaLabel(t, mine)}
                  className={cn(
                    'cursor-pointer transition-opacity',
                    onlyMine && !mine && 'opacity-35',
                  )}
                  onClick={() => select(t.id)}
                />
              );
            })}
            {area.tables.length === 0 && (
              <p className="absolute inset-0 grid place-items-center text-sm text-mute">
                {area.name} no tiene mesas.
              </p>
            )}
          </FloorCanvas>
          <div className="mt-3">
            <FloorLegend />
          </div>
        </div>

        <aside className="self-start rounded-2xl bg-sunk/60 p-4 min-[901px]:sticky min-[901px]:top-[calc(16px+var(--banner-h))]">
          {selected ? (
            <TablePanel
              key={selected.id}
              table={selected}
              areas={areas.data}
              branchId={branch.id}
              user={floorUser}
              now={now}
              onNavigate={select}
            />
          ) : (
            <div className="grid justify-items-center gap-1 px-2 py-12 text-center text-sm text-mute">
              <MousePointerClick className="mb-1 size-5" aria-hidden />
              <b className="text-ink">Elegí una mesa</b>
              Vas a ver sus pedidos, el total y las acciones.
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
