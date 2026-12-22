'use client';

import { type PickupBoard, type PickupBoardScreen, RealtimeEvent } from '@gastro/shared';
import { useQueryClient } from '@tanstack/react-query';
import { WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { orderKeys, usePickupBoard } from '@/lib/orders';
import { usePublicRoom } from '@/lib/realtime';
import { cn } from '@/lib/utils';

/** Un número recién listo se destaca en verde y a los 8 s se calma. */
const FRESH_MS = 8_000;
/** Lo más reciente primero; en una TV no entran infinitos. */
const MAX_READY = 12;
const MAX_PREPARING = 18;

interface Props {
  restaurant: string;
  branch: string;
  initial: PickupBoardScreen;
}

export function PickupBoardView({ restaurant, branch, initial }: Props) {
  const qc = useQueryClient();
  const key = orderKeys.pickupBoard(restaurant, branch);
  const { data } = usePickupBoard(restaurant, branch, initial);
  const realtime = usePublicRoom(
    { room: 'pickup', branchId: initial.branch.id },
    {
      [RealtimeEvent.PICKUP_BOARD_UPDATED]: (board: PickupBoard) =>
        qc.setQueryData<PickupBoardScreen>(key, (prev) => (prev ? { ...prev, ...board } : prev)),
    },
    () => void qc.invalidateQueries({ queryKey: key }),
  );
  const fresh = useFresh(data.ready);
  const ready = [...data.ready].reverse().slice(0, MAX_READY);
  const preparing = data.preparing.slice(0, MAX_PREPARING);
  const offline = realtime.offlineSince !== null;

  return (
    <main className="grid min-h-dvh grid-rows-[auto_minmax(0,1fr)] bg-tv-bg text-k-ink">
      <header className="flex items-center justify-between gap-4 px-[clamp(14px,3vw,40px)] py-[clamp(10px,2vw,24px)] text-[clamp(12px,1.5vw,20px)] text-k-mute">
        <span className="flex items-center gap-[0.6em]">
          <BrandLogo className="size-[2em] rounded-[0.45em]" />
          {data.restaurant.name}, {data.branch.name}
        </span>
        <span className="flex items-center gap-2 text-right">
          {offline && <WifiOff className="size-[1em] text-k-new" aria-label="Sin conexión" />}
          Retirá con tu número y tu código
        </span>
      </header>
      <div className="grid grid-cols-1 gap-[clamp(14px,3vw,40px)] px-[clamp(14px,3vw,40px)] pb-[clamp(14px,3vw,36px)] min-[600px]:grid-cols-[1fr_1.4fr]">
        <section aria-labelledby="tv-prep">
          <h2
            id="tv-prep"
            className="mb-[clamp(8px,1.4vw,18px)] text-[clamp(14px,1.9vw,26px)] font-medium text-k-mute"
          >
            En preparación
          </h2>
          <Numbers values={preparing} empty="—" />
        </section>
        <section aria-labelledby="tv-ready" aria-live="polite">
          <h2
            id="tv-ready"
            className="mb-[clamp(8px,1.4vw,18px)] text-[clamp(14px,1.9vw,26px)] font-medium text-k-mute"
          >
            Listos para retirar
          </h2>
          <Numbers values={ready} empty="Todavía ninguno" ready fresh={fresh} />
        </section>
      </div>
    </main>
  );
}

function Numbers({
  values,
  empty,
  ready = false,
  fresh,
}: {
  values: number[];
  empty: string;
  ready?: boolean;
  fresh?: Set<number>;
}) {
  if (values.length === 0) {
    return <p className="text-[clamp(14px,1.8vw,24px)] text-tv-dim">{empty}</p>;
  }
  return (
    <ul className="flex flex-wrap content-start gap-[clamp(6px,1.2vw,16px)]">
      {values.map((n) => (
        <li
          key={n}
          className={cn(
            'tv-num text-[clamp(26px,4.6vw,66px)] leading-[1.1] font-bold tracking-[-0.03em]',
            ready ? 'rounded-[clamp(8px,1vw,16px)] px-[0.3em]' : 'text-tv-dim',
            ready && (fresh?.has(n) ? 'bg-k-ok text-k-on-ok' : 'bg-tv-chip text-k-ink'),
          )}
        >
          {n}
        </li>
      ))}
    </ul>
  );
}

/** Números que pasaron a "listos" en los últimos 8 s (no los que ya estaban al abrir). */
function useFresh(ready: number[]): Set<number> {
  const known = useRef<Set<number> | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [fresh, setFresh] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (known.current === null) {
      known.current = new Set(ready);
      return;
    }
    const added = ready.filter((n) => !known.current!.has(n));
    known.current = new Set(ready);
    if (added.length === 0) return;
    for (const n of added) {
      clearTimeout(timers.current.get(n));
      timers.current.set(
        n,
        setTimeout(() => {
          timers.current.delete(n);
          setFresh((prev) => {
            const next = new Set(prev);
            next.delete(n);
            return next;
          });
        }, FRESH_MS),
      );
    }
    // En un callback (no en el cuerpo del efecto) para no encadenar renders.
    const raf = requestAnimationFrame(() => setFresh((prev) => new Set([...prev, ...added])));
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  return fresh;
}
