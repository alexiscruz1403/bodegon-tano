'use client';

import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Posición de la opción activa dentro de su grupo, para mover un indicador hasta ahí. */
export function useActiveBox(active: string) {
  const ref = useRef<HTMLElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const item = el.querySelector<HTMLElement>('[data-active="true"]');
      setBox((prev) => {
        if (!item) return null;
        const next = {
          x: item.offsetLeft,
          y: item.offsetTop,
          width: item.offsetWidth,
          height: item.offsetHeight,
        };
        const same =
          prev &&
          prev.x === next.x &&
          prev.y === next.y &&
          prev.width === next.width &&
          prev.height === next.height;
        return same ? prev : next;
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [active]);

  return { ref, box };
}

/** Grupo de opciones excluyentes; el fondo se desliza hasta la elegida. */
export function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
  radio = false,
  className,
  itemClassName,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  /** Se anuncia como opciones de radio en vez de botones presionados. */
  radio?: boolean;
  className?: string;
  itemClassName?: string;
}) {
  const { ref, box } = useActiveBox(value);
  return (
    <div
      ref={ref as React.RefObject<HTMLDivElement>}
      role={radio ? 'radiogroup' : 'group'}
      aria-label={label}
      className={cn('relative flex flex-wrap gap-1 rounded-lg bg-sunk p-1', className)}
    >
      {box && (
        <span
          aria-hidden
          className="absolute top-0 left-0 rounded-md bg-panel shadow-sm transition-[transform,width,height] duration-200 ease-out"
          style={{
            width: box.width,
            height: box.height,
            transform: `translate(${box.x}px, ${box.y}px)`,
          }}
        />
      )}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            data-active={active}
            {...(radio ? { role: 'radio', 'aria-checked': active } : { 'aria-pressed': active })}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              active ? 'text-ink' : 'text-mute hover:text-ink',
              itemClassName,
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
