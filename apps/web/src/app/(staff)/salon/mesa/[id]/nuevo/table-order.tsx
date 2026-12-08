'use client';

import { ErrorBanner, Loading } from '@/components/ui/states';
import { useAreas } from '@/lib/floor';
import { useSession } from '@/lib/session';
import { CounterOrder } from '../../../../caja/nuevo/counter-order';

/** El mozo carga un pedido para una mesa: la mesa viene fija y al enviar vuelve a ella. */
export function TableOrder({ id }: { id: string }) {
  const { data: user } = useSession();
  const areas = useAreas(user?.branches[0]?.id);
  if (areas.isPending) return <Loading />;
  if (areas.error) return <ErrorBanner error={areas.error} />;
  const table = areas.data.flatMap((a) => a.tables).find((t) => t.id === id);
  if (!table) return <ErrorBanner error={new Error('Esta mesa no existe.')} />;
  return (
    <CounterOrder table={{ id: table.id, label: table.label }} backHref={`/salon/mesa/${id}`} />
  );
}
