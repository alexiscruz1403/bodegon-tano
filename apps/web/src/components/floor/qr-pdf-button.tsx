'use client';

import { FileDown, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { downloadBlob } from '@/components/floor/qr-dialog';
import { Button, type ButtonProps } from '@/components/ui/button';
import { errorMessage } from '@/components/ui/states';
import { apiBlob } from '@/lib/api-client';

/** Descarga el PDF para imprimir con los QR de la sucursal, o solo de un salón. */
export function QrPdfButton({
  branchId,
  areaId,
  filename,
  children = 'Descargar PDF',
  variant = 'outline',
}: {
  branchId: string;
  areaId?: string;
  filename: string;
  children?: string;
  variant?: ButtonProps['variant'];
}) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const query = areaId ? `?areaId=${encodeURIComponent(areaId)}` : '';
      downloadBlob(await apiBlob(`/branches/${branchId}/tables/qr.pdf${query}`), filename);
    } catch (error) {
      toast.error(errorMessage(error, 'No se pudo generar el PDF.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant={variant} onClick={() => void download()} disabled={busy}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <FileDown aria-hidden />}
      {children}
    </Button>
  );
}
