'use client';

import { type DiningTable, tableMenuPath } from '@gastro/shared';
import { Download, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { errorMessage } from '@/components/ui/states';
import { apiBlob } from '@/lib/api-client';
import { useRegenerateQr } from '@/lib/floor';

/** QR de una mesa: ver, descargar (PNG/SVG), abrir la carta y regenerar con confirmación. */

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function QrDialog({
  table,
  onClose,
  onRegenerated,
}: {
  table: DiningTable | null;
  onClose: () => void;
  onRegenerated: (t: DiningTable) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const regenerate = useRegenerateQr();

  useEffect(() => {
    if (!table) return;
    let url: string | null = null;
    let cancelled = false;
    apiBlob(`/tables/${table.id}/qr?format=svg`)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch((e: unknown) => toast.error(errorMessage(e)));
    return () => {
      cancelled = true;
      setSrc(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [table]);

  async function save(format: 'svg' | 'png') {
    if (!table) return;
    try {
      downloadBlob(
        await apiBlob(`/tables/${table.id}/qr?format=${format}`),
        `mesa-${table.label}.${format}`,
      );
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <Dialog
      open={Boolean(table)}
      onOpenChange={(o) => {
        if (!o) {
          setConfirmRegen(false);
          onClose();
        }
      }}
    >
      {table && (
        <DialogContent
          title={`QR de la mesa ${table.label}`}
          description="Imprimilo y pegalo en la mesa."
        >
          <div className="mt-4 grid aspect-square place-items-center rounded-xl bg-white p-3">
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element -- blob local del QR
              <img src={src} alt={`QR de la mesa ${table.label}`} className="size-full" />
            ) : (
              <Loader2 className="size-5 animate-spin text-mute" aria-label="Generando QR" />
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void save('png')}>
              <Download aria-hidden />
              PNG
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void save('svg')}>
              <Download aria-hidden />
              SVG
            </Button>
            <Button asChild size="sm" variant="ghost">
              <a href={tableMenuPath(table.qrToken)} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden />
                Abrir carta
              </a>
            </Button>
          </div>
          <div className="mt-4 border-t pt-3">
            {confirmRegen ? (
              <div className="grid gap-2 text-sm">
                <p className="text-mute">
                  El QR impreso deja de funcionar y vas a tener que imprimir el nuevo.
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setConfirmRegen(false)}>
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    disabled={regenerate.isPending}
                    onClick={() =>
                      regenerate.mutate(table.id, {
                        onSuccess: (t) => {
                          toast.success('QR nuevo generado');
                          setConfirmRegen(false);
                          onRegenerated(t);
                        },
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    Generar QR nuevo
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirmRegen(true)}>
                <RefreshCw aria-hidden />
                Regenerar QR
              </Button>
            )}
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
