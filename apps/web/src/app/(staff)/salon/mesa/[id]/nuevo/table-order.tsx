'use client';

import { MenuSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner } from '@/components/ui/states';
import { useAreas } from '@/lib/floor';
import { useCurrentBranch } from '@/lib/branch';
import { CounterOrder } from '../../../../caja/nuevo/counter-order';

/** El mozo carga un pedido para una mesa: la mesa viene fija y al enviar vuelve a ella. */
export function TableOrder({ id }: { id: string }) {
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id);
  if (areas.isPending) return <MenuSkeleton />;
  if (areas.error) return <ErrorBanner error={areas.error} />;
  const table = areas.data.flatMap((a) => a.tables).find((t) => t.id === id);
  if (!table) return <ErrorBanner error={new Error('Esta mesa no existe.')} />;
  return (
    <CounterOrder table={{ id: table.id, label: table.label }} backHref={`/salon/mesa/${id}`} />
  );
}
