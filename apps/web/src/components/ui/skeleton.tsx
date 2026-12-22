'use client';

import { WifiOff } from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { useOnline } from '@/lib/connectivity';
import { cn } from '@/lib/utils';

/** Bloque gris con la forma de lo que va a aparecer. */
export function Skeleton({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      aria-hidden
      className={cn('block animate-pulse rounded-md bg-ink/8', className)}
      {...props}
    />
  );
}

/** Lo que tardan en leerse los datos guardados en el dispositivo. */
const SAVED_DATA_MS = 800;

/** Sin conexión y sin nada guardado para mostrar: no tiene sentido seguir "cargando". */
function useNoSavedData(): boolean {
  const online = useOnline();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (online) return;
    const id = setTimeout(() => setWaited(true), SAVED_DATA_MS);
    return () => {
      clearTimeout(id);
      setWaited(false);
    };
  }, [online]);
  return !online && waited;
}

/**
 * Contenedor accesible. Aparece con un instante de demora: si carga rápido, no parpadea. Sin
 * conexión avisa que no hay datos, salvo que `keep` pida mantener la forma.
 */
export function SkeletonGroup({
  className,
  label = 'Cargando',
  keep = false,
  children,
}: {
  className?: string;
  label?: string;
  keep?: boolean;
  children: ReactNode;
}) {
  const noData = useNoSavedData();
  if (noData && !keep) {
    return (
      <div role="status" className="grid place-items-center px-4 py-16 text-center">
        <WifiOff className="mb-3 size-6 opacity-70" aria-hidden />
        <p className="font-semibold">Esta pantalla no tiene datos guardados</p>
        <p className="mt-1 text-sm opacity-70">Se carga sola cuando vuelva la conexión.</p>
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-label={label}
      className={cn('animate-[fade-in_200ms_ease-out_100ms_both]', className)}
    >
      {children}
    </div>
  );
}

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Anchos variados para que no parezca una grilla. */
const WIDTHS = ['w-2/5', 'w-3/5', 'w-1/2', 'w-1/3', 'w-2/3'];

/** Filas dentro de un panel: tablas y listados de administración. */
export function ListSkeleton({ rows = 5, avatar = false }: { rows?: number; avatar?: boolean }) {
  return (
    <SkeletonGroup className="divide-y rounded-xl bg-panel shadow-mise">
      {times(rows).map((i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          {avatar && <Skeleton className="size-9 shrink-0 rounded-full" />}
          <div className="grid grow gap-2">
            <Skeleton className={cn('h-3.5', WIDTHS[i % WIDTHS.length])} />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-8 w-16 shrink-0" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Tarjetas en grilla: productos, pedidos, sucursales, QR. */
export function CardGridSkeleton({
  count = 6,
  image = false,
  className = 'sm:grid-cols-2 xl:grid-cols-3',
}: {
  count?: number;
  image?: boolean;
  className?: string;
}) {
  return (
    <SkeletonGroup className={cn('grid gap-3', className)}>
      {times(count).map((i) => (
        <div key={i} className="grid content-start gap-3 rounded-xl bg-panel p-4 shadow-mise">
          {image && <Skeleton className="aspect-[4/3] w-full rounded-lg" />}
          <Skeleton className={cn('h-4', WIDTHS[i % WIDTHS.length])} />
          <Skeleton className="h-3 w-4/5" />
          <div className="flex items-center justify-between pt-1">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Formulario con título, campos y botón. */
export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <SkeletonGroup className="grid max-w-[760px] gap-5">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-5 rounded-xl bg-panel p-4 shadow-mise sm:p-5">
        {times(fields).map((i) => (
          <div key={i} className="grid gap-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-10 w-36 justify-self-end" />
    </SkeletonGroup>
  );
}

/** Detalle de un pedido o de una mesa. */
export function DetailSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <SkeletonGroup className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="grid grow gap-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-3.5 w-44" />
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
      <div className="grid gap-4 border-y py-4">
        {times(rows).map((i) => (
          <div key={i} className="flex justify-between gap-6">
            <Skeleton className={cn('h-3.5', WIDTHS[i % WIDTHS.length])} />
            <Skeleton className="h-3.5 w-16 shrink-0" />
          </div>
        ))}
      </div>
      <Skeleton className="h-11 w-full" />
    </SkeletonGroup>
  );
}

/** Resumen: indicadores arriba y bloques abajo. */
export function DashboardSkeleton() {
  return (
    <SkeletonGroup className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {times(4).map((i) => (
          <div key={i} className="grid gap-3 rounded-xl bg-panel p-4 shadow-mise">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-28" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </SkeletonGroup>
  );
}

const TILES = [
  'top-[12%] left-[6%] size-16 rounded-full',
  'top-[12%] left-[30%] size-16',
  'top-[12%] left-[56%] h-16 w-28',
  'top-[52%] left-[8%] h-16 w-28',
  'top-[52%] left-[42%] size-16 rounded-full',
  'top-[52%] left-[70%] size-16',
];

/** Plano del salón. */
export function FloorSkeleton({ className }: { className?: string }) {
  return (
    <SkeletonGroup
      className={cn('relative h-[min(60dvh,420px)] overflow-hidden rounded-2xl bg-sunk', className)}
    >
      {TILES.map((t) => (
        <Skeleton key={t} className={cn('absolute', t)} />
      ))}
    </SkeletonGroup>
  );
}

/** Carta: encabezado de categoría y filas con foto. */
export function MenuSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <SkeletonGroup className="grid gap-4">
      <div className="flex gap-2 overflow-hidden">
        {times(4).map((i) => (
          <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-full" />
        ))}
      </div>
      {times(rows).map((i) => (
        <div key={i} className="flex gap-3">
          <div className="grid grow content-start gap-2 py-1">
            <Skeleton className={cn('h-4', WIDTHS[i % WIDTHS.length])} />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3.5 w-16" />
          </div>
          <Skeleton className="size-20 shrink-0 rounded-xl" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Tickets de cocina, con los colores de esa pantalla. */
export function TicketsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <SkeletonGroup className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {times(count).map((i) => (
        <div key={i} className="grid content-start gap-3 rounded-xl bg-k-card p-4">
          <Skeleton className="h-8 w-20 bg-k-ink/10" />
          <Skeleton className="h-4 w-4/5 bg-k-ink/10" />
          <Skeleton className="h-4 w-3/5 bg-k-ink/10" />
          <Skeleton className="mt-6 h-12 w-full bg-k-ink/10" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Panel completo mientras se recupera la sesión: menú lateral y contenido. */
export function ShellSkeleton() {
  return (
    <SkeletonGroup
      keep
      className="grid min-h-[calc(100dvh-var(--banner-h))] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[232px_minmax(0,1fr)] md:grid-rows-1"
    >
      <div className="flex h-14 items-center gap-3 border-b bg-panel px-4 md:hidden">
        <Skeleton className="size-6" />
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="hidden h-dvh content-start gap-3 border-r bg-panel p-5 md:grid">
        <Skeleton className="mb-3 h-4 w-32" />
        {times(6).map((i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </div>
      <div className="grid content-start gap-5 px-4 pt-5 sm:p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-3.5 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </SkeletonGroup>
  );
}

/** Carta pública completa: local, estado y categorías. */
export function MenuPageSkeleton() {
  return (
    <div className="mx-auto min-h-dvh max-w-[560px] bg-panel px-[18px] pt-5 sm:my-6 sm:min-h-0 sm:rounded-3xl sm:pb-6 sm:shadow-mise">
      <div className="mb-6 flex items-center gap-2.5">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="grid grow gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
      </div>
      <MenuSkeleton />
    </div>
  );
}
