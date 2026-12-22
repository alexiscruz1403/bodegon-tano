'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { TablePanel } from '@/components/floor/table-panel';
import { Button } from '@/components/ui/button';
import { LiveIndicator } from '@/components/ui/live-indicator';
import { RefreshButton } from '@/components/ui/refresh-button';
import { DetailSkeleton } from '@/components/ui/skeleton';
import { ErrorBanner } from '@/components/ui/states';
import { useAreas } from '@/lib/floor';
import { useNow } from '@/lib/use-now';
import { useCurrentBranch } from '@/lib/branch';
import { useSession } from '@/lib/session';

/** Mesa en el celular del mozo: el mismo panel del plano, a pantalla completa. */
export function TablePage({ id }: { id: string }) {
  const { data: user } = useSession();
  const router = useRouter();
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id, { live: true });
  const now = useNow(30_000);

  if (!user || !branch || areas.isPending) return <DetailSkeleton />;
  if (areas.error) return <ErrorBanner error={areas.error} />;
  const table = areas.data.flatMap((a) => a.tables).find((t) => t.id === id);

  return (
    <section className="enter mx-auto max-w-[520px]">
      <div className="mb-4 flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/salon" aria-label="Volver al salón">
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
        </Button>
        <span className="grow" />
        <LiveIndicator />
        <RefreshButton keys={[['floor'], ['orders']]} />
      </div>
      {table ? (
        <TablePanel
          table={table}
          areas={areas.data}
          branchId={branch.id}
          user={{ id: user.id, role: user.role }}
          now={now}
          onNavigate={(next) => router.replace(next ? `/salon/mesa/${next}` : '/salon')}
        />
      ) : (
        <ErrorBanner error={new Error('Esta mesa no existe.')} />
      )}
    </section>
  );
}
