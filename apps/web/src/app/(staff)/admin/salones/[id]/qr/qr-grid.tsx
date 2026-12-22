'use client';

import { type DiningTable, tableMenuPath } from '@gastro/shared';
import { ArrowLeft, Download, Link2, QrCode } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { QrDialog, downloadBlob } from '@/components/floor/qr-dialog';
import { QrPdfButton } from '@/components/floor/qr-pdf-button';
import { Button } from '@/components/ui/button';
import { CardGridSkeleton, Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner, errorMessage } from '@/components/ui/states';
import { apiBlob } from '@/lib/api-client';
import { useAreas } from '@/lib/floor';
import { useCurrentBranch } from '@/lib/branch';

/** QR por mesa de un salón: copiar enlace, descargar PNG, ver y regenerar (DESIGN §12.7). */
export function QrGrid({ areaId }: { areaId: string }) {
  const branch = useCurrentBranch();
  const areas = useAreas(branch?.id);
  const [open, setOpen] = useState<DiningTable | null>(null);

  if (areas.isPending)
    return <CardGridSkeleton image count={8} className="grid-cols-2 lg:grid-cols-4" />;
  if (areas.error) return <ErrorBanner error={areas.error} />;
  const area = areas.data.find((a) => a.id === areaId);
  if (!area) return <ErrorBanner error={new Error('Este salón no existe o está inactivo.')} />;

  return (
    <section className="enter">
      <header className="mb-5 flex flex-wrap items-start gap-3">
        <div className="grow">
          <h1 className="text-3xl tracking-tight">QR de {area.name}</h1>
          <p className="max-w-[460px] text-sm text-mute">
            Cada mesa tiene un QR único que abre la carta asociada a ella. Regenerarlo invalida el
            anterior, por ejemplo si alguien se llevó la tarjeta.
          </p>
        </div>
        {branch && area.tables.length > 0 && (
          <QrPdfButton branchId={branch.id} areaId={area.id} filename={`qr-${area.name}.pdf`} />
        )}
        <Button asChild variant="ghost">
          <Link href="/admin/salones">
            <ArrowLeft aria-hidden />
            Salones
          </Link>
        </Button>
      </header>

      {area.tables.length === 0 ? (
        <EmptyState icon={QrCode} title={`${area.name} no tiene mesas`}>
          Agregalas desde el editor del plano.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
          {area.tables.map((t) => (
            <QrCard key={t.id} table={t} onOpen={() => setOpen(t)} />
          ))}
        </ul>
      )}
      <QrDialog table={open} onClose={() => setOpen(null)} onRegenerated={setOpen} />
    </section>
  );
}

function QrCard({ table, onOpen }: { table: DiningTable; onOpen: () => void }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    apiBlob(`/tables/${table.id}/qr?format=svg`)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => setSrc(null));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [table.id, table.qrToken]);

  const link = () => new URL(tableMenuPath(table.qrToken), window.location.origin).toString();

  return (
    <li className="rounded-2xl bg-panel p-3.5 text-center shadow-mise">
      <button
        type="button"
        onClick={onOpen}
        className="mx-auto mb-2 block aspect-square w-full max-w-[120px] rounded-lg bg-white p-1"
        aria-label={`Ver QR de la mesa ${table.label}`}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob local del QR
          <img src={src} alt="" className="size-full" />
        ) : (
          <Skeleton className="size-full bg-black/8" />
        )}
      </button>
      <b className="font-semibold">Mesa {table.label}</b>
      <div className="mt-2 flex justify-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          aria-label={`Copiar enlace de la mesa ${table.label}`}
          onClick={() =>
            void navigator.clipboard
              .writeText(link())
              .then(() => toast.success('Enlace copiado'))
              .catch(() => toast.error('No se pudo copiar el enlace.'))
          }
        >
          <Link2 aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          aria-label={`Descargar PNG de la mesa ${table.label}`}
          onClick={() =>
            void apiBlob(`/tables/${table.id}/qr?format=png`)
              .then((blob) => downloadBlob(blob, `mesa-${table.label}.png`))
              .catch((e: unknown) => toast.error(errorMessage(e)))
          }
        >
          <Download aria-hidden />
        </Button>
      </div>
    </li>
  );
}
