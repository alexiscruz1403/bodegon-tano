'use client';

import { type KitchenOrder } from '@gastro/shared';
import { ChefHat, Maximize, Minimize, ToggleRight, Volume2, VolumeX, WifiOff } from 'lucide-react';
import Link from 'next/link';
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { KitchenTicket } from '@/components/kitchen/kitchen-ticket';
import { RefreshButton } from '@/components/ui/refresh-button';
import { TicketsSkeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/components/ui/states';
import { orderKeys, useItemStatus, useKitchenOrders, useKitchenStatus } from '@/lib/orders';
import { useRealtimeStatus } from '@/lib/realtime';
import { useCurrentBranch } from '@/lib/branch';
import { useFullscreen, useServiceWorker, useWakeLock } from '@/lib/kitchen-device';
import { playChime, unlockSound } from '@/lib/sound';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'queue' | 'preparing';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'queue', label: 'En cola' },
  { id: 'preparing', label: 'Preparando' },
];

const SOUND_KEY = 'gastro.kds.sound';
/** Un corte breve no merece la franja: el socket reconecta solo. */
const OFFLINE_GRACE_MS = 3_000;

/** Pantalla de cocina (RF-KIT-01..06): tablet, manos ocupadas, botones grandes. */
export function Kitchen() {
  const branch = useCurrentBranch();
  const query = useKitchenOrders(branch?.id);
  const change = useKitchenStatus(branch?.id);
  const itemStatus = useItemStatus(branch?.id);
  const realtime = useRealtimeStatus('staff');
  const [filter, setFilter] = useState<Filter>('all');
  const [sound, setSound] = useSound();
  const now = useNow(1_000);
  const fullscreen = useFullscreen();
  useWakeLock();
  useServiceWorker();

  useNewOrderChime(query.data, sound);

  const orders = query.data ?? [];
  const visible = orders.filter((o) =>
    filter === 'all'
      ? true
      : filter === 'queue'
        ? o.status === 'CONFIRMED'
        : o.status === 'PREPARING',
  );
  const counts = {
    all: orders.length,
    queue: orders.filter((o) => o.status === 'CONFIRMED').length,
    preparing: orders.filter((o) => o.status === 'PREPARING').length,
  };
  // El servidor manda los segundos al responder; desde ahí cuenta el reloj local.
  const elapsedOf = (o: KitchenOrder) =>
    o.elapsedSeconds + Math.max(0, Math.floor((now - query.dataUpdatedAt) / 1000));

  const act = useCallback(
    (o: KitchenOrder) => {
      if (change.isPending) return;
      change.mutate(
        { id: o.id, status: o.status === 'CONFIRMED' ? 'PREPARING' : 'READY' },
        { onError: (err) => toast.error(errorMessage(err)) },
      );
    },
    [change],
  );

  // Atajos: 1 a 9 cambian el estado del ticket en esa posición.
  const visibleRef = useRef(visible);
  useEffect(() => {
    visibleRef.current = visible;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [role=dialog]'))
        return;
      const n = Number(e.key);
      const order = n >= 1 && n <= 9 ? visibleRef.current[n - 1] : undefined;
      if (order) {
        e.preventDefault();
        act(order);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act]);

  const offlineFor =
    realtime.offlineSince && now - realtime.offlineSince > OFFLINE_GRACE_MS
      ? Math.floor((now - realtime.offlineSince) / 1000)
      : null;

  return (
    <div
      className="flex min-h-[calc(100dvh-56px)] grow flex-col bg-k-bg text-k-ink md:min-h-dvh"
      onPointerDown={sound ? unlockSound : undefined}
    >
      {offlineFor !== null && (
        <div
          role="status"
          className="flex items-center gap-2.5 bg-k-new-bg px-4 py-2.5 text-sm font-semibold text-k-new"
        >
          <WifiOff className="size-4 shrink-0" aria-hidden />
          Sin conexión desde hace {offlineFor} s. Reintentando… Los tiempos siguen contando.
        </div>
      )}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2.5 bg-k-head px-4 py-3 shadow-[0_1px_0_var(--k-line)]">
        <h1 className="text-lg">Cocina</h1>
        <div
          className="flex gap-0.5 rounded-[10px] bg-k-raise p-[3px]"
          role="group"
          aria-label="Filtrar"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-k-mute aria-pressed:bg-k-sel aria-pressed:text-k-ink"
            >
              {f.label} <span className="opacity-60">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <span className="grow" />
        <span
          className={cn(
            'flex items-center gap-1.5 text-sm font-semibold',
            realtime.connected ? 'text-k-ok' : 'text-k-mute',
          )}
        >
          <span
            className={cn('size-2 rounded-full', realtime.connected ? 'bg-k-ok' : 'bg-k-faint')}
            aria-hidden
          />
          {realtime.connected ? 'En vivo' : 'Conectando'}
        </span>
        <RefreshButton
          className="rounded-[10px] bg-k-raise text-k-ink hover:bg-k-sel hover:text-k-ink"
          keys={[orderKeys.kitchen(branch?.id ?? '-')]}
        />
        <KitchenButton
          aria-pressed={sound}
          onClick={() => {
            if (!sound) {
              unlockSound();
              playChime();
            }
            setSound(!sound);
          }}
        >
          {sound ? (
            <Volume2 className="size-4" aria-hidden />
          ) : (
            <VolumeX className="size-4" aria-hidden />
          )}
          Sonido
        </KitchenButton>
        {fullscreen.supported && (
          <KitchenButton aria-pressed={fullscreen.active} onClick={fullscreen.toggle}>
            {fullscreen.active ? (
              <Minimize className="size-4" aria-hidden />
            ) : (
              <Maximize className="size-4" aria-hidden />
            )}
            {fullscreen.active ? 'Salir de pantalla completa' : 'Pantalla completa'}
          </KitchenButton>
        )}
        <KitchenButton asLink href="/disponibilidad">
          <ToggleRight className="size-4" aria-hidden />
          Disponibilidad
        </KitchenButton>
      </header>

      <div className="grow">
        {query.isPending ? (
          <TicketsSkeleton />
        ) : query.error && !query.data ? (
          <p role="alert" className="p-6 text-k-late">
            {errorMessage(query.error)}
          </p>
        ) : visible.length === 0 ? (
          <div className="flex min-h-[470px] flex-col items-center justify-center gap-2 text-center text-k-mute">
            <ChefHat className="mb-1 size-8" aria-hidden />
            <b className="text-lg text-k-ink">
              {filter === 'preparing' ? 'Nada en preparación' : 'Sin pedidos en cola'}
            </b>
            <span>Los nuevos aparecen acá con sonido.</span>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] content-start gap-3 p-3.5">
            {visible.map((o, i) => (
              <KitchenTicket
                key={o.id}
                order={o}
                elapsed={elapsedOf(o)}
                shortcut={i < 9 ? i + 1 : null}
                pending={change.isPending && change.variables?.id === o.id}
                onAction={() => act(o)}
                onItem={(itemId, status) =>
                  itemStatus.mutate(
                    { orderId: o.id, itemId, status },
                    { onError: (e) => toast.error(errorMessage(e)) },
                  )
                }
              />
            ))}
          </div>
        )}
      </div>

      <footer className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-[13px] text-k-mute shadow-[0_-1px_0_var(--k-line)]">
        <span>Más viejo primero</span>
        <span>Atajos: las teclas 1 a 9 cambian el estado de cada ticket</span>
      </footer>
    </div>
  );
}

function KitchenButton({
  asLink,
  href,
  className,
  ...props
}: ComponentProps<'button'> & { asLink?: boolean; href?: string }) {
  const cls = cn(
    'inline-flex min-h-10 items-center gap-2 rounded-[10px] bg-k-raise px-3.5 text-sm font-semibold text-k-ink transition-transform duration-150 active:scale-[0.97] aria-pressed:bg-k-sel',
    className,
  );
  if (asLink && href) {
    return (
      <Link href={href} className={cls}>
        {props.children}
      </Link>
    );
  }
  return <button type="button" className={cls} {...props} />;
}

/** Reloj de pantalla: un re-render por intervalo. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const soundListeners = new Set<() => void>();
const readSound = () => localStorage.getItem(SOUND_KEY) !== 'off';

/** Preferencia de sonido de esta tablet, en localStorage. */
function useSound(): [boolean, (on: boolean) => void] {
  const sound = useSyncExternalStore(
    (listener) => {
      soundListeners.add(listener);
      return () => soundListeners.delete(listener);
    },
    readSound,
    () => true,
  );
  const setSound = (on: boolean) => {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
    for (const l of soundListeners) l();
  };
  return [sound, setSound];
}

/** Suena cuando aparece en cola un pedido que no estaba (por socket o por el refresco). */
function useNewOrderChime(orders: KitchenOrder[] | undefined, enabled: boolean): void {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!orders) return;
    if (seen.current === null) {
      seen.current = new Set(orders.map((o) => o.id));
      return;
    }
    const fresh = orders.filter((o) => !seen.current!.has(o.id));
    for (const o of orders) seen.current.add(o.id);
    if (enabled && fresh.some((o) => o.status === 'CONFIRMED')) playChime();
  }, [orders, enabled]);
}
