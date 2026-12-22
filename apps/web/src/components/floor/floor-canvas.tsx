'use client';

import { FLOOR_DOT_GRID } from '@gastro/shared';
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Lienzo del plano: fondo `--sunk` con grilla de puntos de 20 px y las mesas en px lógicos. Con
 * `fit` se escala para entrar en el ancho disponible (vista del salón); sin `fit` se desplaza
 * (editor, donde 1 px lógico = 1 px de pantalla).
 */
export function FloorCanvas({
  width,
  height,
  fit = false,
  className,
  canvasRef,
  onBackgroundClick,
  children,
}: {
  width: number;
  height: number;
  fit?: boolean;
  className?: string;
  canvasRef?: Ref<HTMLDivElement>;
  onBackgroundClick?: () => void;
  children: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    if (!fit || !outer.current) return;
    const el = outer.current;
    const observer = new ResizeObserver(([entry]) => {
      const available = entry?.contentRect.width ?? width;
      setScale(Math.min(1, available / width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fit, width]);

  return (
    <div ref={outer} className={cn(fit ? 'w-full' : 'overflow-auto', className)}>
      <div style={fit ? { height: height * scale } : undefined}>
        <div
          ref={canvasRef}
          className="relative origin-top-left rounded-2xl bg-sunk"
          style={{
            width,
            height,
            transform: fit && scale !== 1 ? `scale(${scale})` : undefined,
            backgroundImage: 'radial-gradient(var(--line2) 1px, transparent 1px)',
            backgroundSize: `${FLOOR_DOT_GRID}px ${FLOOR_DOT_GRID}px`,
            // El dedo desplaza la pantalla y el lienzo; cada mesa decide si se arrastra.
            touchAction: 'manipulation',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onBackgroundClick?.();
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/** Tamaño del lienzo que entra todas las mesas con aire alrededor. */
export function contentSize(
  tables: readonly { posX: number; posY: number; width: number; height: number }[],
  min = { width: 640, height: 360 },
): { width: number; height: number } {
  const right = Math.max(0, ...tables.map((t) => t.posX + t.width));
  const bottom = Math.max(0, ...tables.map((t) => t.posY + t.height));
  return { width: Math.max(min.width, right + 60), height: Math.max(min.height, bottom + 60) };
}
