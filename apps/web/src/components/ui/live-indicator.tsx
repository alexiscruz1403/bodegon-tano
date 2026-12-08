'use client';

import { useRealtimeStatus } from '@/lib/realtime';
import { cn } from '@/lib/utils';

/** "En vivo" / "Reconectando…" del socket del personal (DESIGN §10.6). */
export function LiveIndicator({ className }: { className?: string }) {
  const { connected } = useRealtimeStatus('staff');
  return (
    <span
      role="status"
      className={cn(
        'flex items-center gap-1.5 text-[12.5px] font-medium',
        connected ? 'text-ok' : 'text-mute',
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', connected ? 'bg-ok' : 'bg-faint')} />
      {connected ? 'En vivo' : 'Reconectando…'}
    </span>
  );
}
