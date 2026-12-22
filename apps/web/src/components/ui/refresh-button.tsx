'use client';

import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { checkConnection, isOnline } from '@/lib/connectivity';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from './button';

/** Un giro mínimo, para que se note que hizo algo aunque responda al instante. */
const MIN_SPIN_MS = 500;

/** Vuelve a pedir los datos de la pantalla. Lo que no está a la vista queda marcado como viejo. */
export function RefreshButton({
  keys = [],
  onRefresh,
  className,
  variant = 'ghost',
  ...props
}: {
  keys?: readonly QueryKey[];
  /** Para lo que no pasa por React Query (páginas renderizadas en el servidor). */
  onRefresh?: () => void | Promise<unknown>;
} & Omit<ButtonProps, 'onClick' | 'children' | 'size' | 'asChild'>) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setBusy(true);
    if (!isOnline() && !(await checkConnection())) {
      toast.error('Sin conexión. Se actualiza solo cuando vuelva.');
      setBusy(false);
      return;
    }
    const spin = new Promise((resolve) => setTimeout(resolve, MIN_SPIN_MS));
    try {
      await Promise.all([
        ...keys.map((queryKey) => qc.invalidateQueries({ queryKey }, { throwOnError: true })),
        onRefresh?.(),
      ]);
    } catch {
      toast.error('No pudimos actualizar. Probá de nuevo.');
    }
    await spin;
    setBusy(false);
  };

  return (
    <Button
      type="button"
      variant={variant}
      size="icon"
      aria-label="Actualizar"
      title="Actualizar"
      aria-busy={busy}
      disabled={busy}
      className={cn('shrink-0 disabled:opacity-100', className)}
      onClick={() => void refresh()}
      {...props}
    >
      <RefreshCw className={cn(busy && 'animate-spin')} aria-hidden />
    </Button>
  );
}
