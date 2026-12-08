'use client';

import { type DiningTable, TableShape, TableStatus } from '@gastro/shared';
import { Check } from 'lucide-react';
import { type ComponentProps, type ReactNode, forwardRef } from 'react';
import { cn } from '@/lib/utils';

export const STATUS_LABEL: Record<TableStatus, string> = {
  AVAILABLE: 'libre',
  OCCUPIED: 'ocupada',
  RESERVED: 'reservada',
};

/** Minutos desde que se abrió la mesa. */
export function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

type TileTable = Pick<
  DiningTable,
  'label' | 'capacity' | 'shape' | 'posX' | 'posY' | 'width' | 'height' | 'rotation'
> &
  Partial<Pick<DiningTable, 'status' | 'session'>>;

/**
 * Mesa del plano (DESIGN §9.12). La forma rota; el texto queda derecho para leerse siempre.
 * Libre: panel; ocupada: tinta; reservada: borde ámbar. "Mis mesas": anillo de acento con offset;
 * seleccionada: halo de acento. Esquina: pedidos por confirmar (ámbar) y listos (verde).
 */
export const TableTile = forwardRef<
  HTMLButtonElement,
  {
    table: TileTable;
    selected?: boolean;
    mine?: boolean;
    now?: number;
    dragging?: boolean;
    /** Contenido extra dentro de la mesa (el handle de tamaño del editor). */
    children?: ReactNode;
  } & Omit<ComponentProps<'button'>, 'children'>
>(function TableTile(
  { table, selected, mine, now, dragging, className, style, children, ...props },
  ref,
) {
  const status = table.status ?? TableStatus.AVAILABLE;
  const occupied = status === TableStatus.OCCUPIED;
  const session = table.session;
  const guests = session?.guests ?? null;
  const minutes = session && now ? minutesSince(session.openedAt, now) : null;

  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        'group absolute grid place-items-center outline-none select-none',
        'focus-visible:z-10',
        selected || dragging ? 'z-10' : null,
        className,
      )}
      style={{
        left: table.posX,
        top: table.posY,
        width: table.width,
        height: table.height,
        ...style,
      }}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-0 transition-shadow duration-150',
          table.shape === TableShape.ROUND ? 'rounded-full' : 'rounded-[10px]',
          occupied ? 'bg-ink' : 'bg-panel',
          status === TableStatus.RESERVED
            ? 'shadow-[inset_0_0_0_2px_var(--warn),var(--shadow)]'
            : 'shadow-mise',
          mine && 'outline-2 outline-offset-3 outline-acc',
          (selected || dragging) && 'ring-3 ring-acc',
          'group-focus-visible:ring-3 group-focus-visible:ring-acc',
        )}
        style={table.rotation ? { transform: `rotate(${table.rotation}deg)` } : undefined}
      />
      <span
        className={cn(
          'relative grid justify-items-center leading-tight',
          occupied ? 'text-panel' : 'text-ink',
        )}
      >
        <b className="text-[17px] font-semibold">{table.label}</b>
        <small
          className={cn(
            'flex gap-1.5 text-[11px] font-medium',
            occupied ? 'text-panel/75' : 'text-mute',
          )}
        >
          {occupied ? (
            <>
              {guests !== null && <span>{guests} p.</span>}
              {minutes !== null && <span>{minutes}′</span>}
            </>
          ) : (
            <span>{table.capacity} p.</span>
          )}
        </small>
      </span>
      {session && (session.pendingCount > 0 || session.readyCount > 0) && (
        <span className="absolute -top-1.5 -right-1.5 flex gap-0.5" aria-hidden>
          {session.pendingCount > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-warn text-[11px] font-bold text-white shadow-mise">
              {session.pendingCount}
            </span>
          )}
          {session.readyCount > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-ok text-white shadow-mise">
              <Check className="size-3" strokeWidth={3} />
            </span>
          )}
        </span>
      )}
      {children}
    </button>
  );
});

/** Etiqueta accesible: "Mesa 12, ocupada, 2 por confirmar, 1 listo". */
export function tableAriaLabel(table: TileTable, mine?: boolean): string {
  const parts = [`Mesa ${table.label}`, STATUS_LABEL[table.status ?? 'AVAILABLE']];
  if (mine) parts.push('tuya');
  if (table.session?.pendingCount) parts.push(`${table.session.pendingCount} por confirmar`);
  if (table.session?.readyCount) parts.push(`${table.session.readyCount} listo para llevar`);
  return parts.join(', ');
}
