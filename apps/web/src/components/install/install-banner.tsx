'use client';

import { Download, Share, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { InstallableApp } from '@/lib/app-manifest';
import { useInstall } from '@/lib/install';
import { cn } from '@/lib/utils';

export function IosInstallSteps() {
  return (
    <>
      Tocá <Share className="inline size-4 align-text-bottom" aria-hidden /> <b>Compartir</b> en el
      navegador y después <b>Agregar a inicio</b>.
    </>
  );
}

/** Ofrece instalar la app. Al cerrarlo no vuelve por 30 días en este dispositivo. */
export function InstallBanner({
  app,
  tone = 'default',
  className,
}: {
  app: InstallableApp;
  tone?: 'default' | 'kitchen';
  className?: string;
}) {
  const { mode, dismissed, install, dismiss } = useInstall(app);
  if (!mode || dismissed) return null;
  const kitchen = tone === 'kitchen';

  return (
    <section
      aria-label="Instalar la app"
      className={cn(
        'flex items-center gap-3 rounded-lg py-2.5 pr-1.5 pl-3.5 text-sm',
        kitchen ? 'rounded-none bg-k-raise text-k-ink' : 'bg-acc/10',
        className,
      )}
    >
      <Download className={cn('size-5 shrink-0', !kitchen && 'text-acc')} aria-hidden />
      <p className="min-w-0 grow">
        <b className="block font-semibold">Instalá {app.name}</b>
        <span className={kitchen ? 'text-k-mute' : 'text-mute'}>
          {mode === 'ios' ? <IosInstallSteps /> : 'Abrila directo desde tu pantalla de inicio.'}
        </span>
      </p>
      {mode === 'prompt' && (
        <Button size="sm" className="shrink-0" onClick={install}>
          Instalar
        </Button>
      )}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Cerrar el aviso de instalación"
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-sm',
          kitchen ? 'text-k-mute hover:text-k-ink' : 'text-mute hover:text-ink',
        )}
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
