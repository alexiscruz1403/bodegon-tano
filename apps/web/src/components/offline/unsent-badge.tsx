'use client';

import { CloudUpload } from 'lucide-react';
import { useOutbox } from '@/lib/outbox/store';
import { useCurrentUser } from '@/lib/session';
import { cn } from '@/lib/utils';

/** Tiene cambios hechos sin conexión que todavía no llegaron al servidor. */
export function useIsUnsent(orderId: string): boolean {
  const { pending } = useOutbox(useCurrentUser()?.id);
  return pending.some((e) => e.orderId === orderId);
}

export function UnsentBadge({ orderId, className }: { orderId: string; className?: string }) {
  if (!useIsUnsent(orderId)) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-warn/15 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-warn',
        className,
      )}
    >
      <CloudUpload className="size-3.5" aria-hidden />
      Sin enviar
    </span>
  );
}
