'use client';

import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import type { InstallableApp } from '@/lib/app-manifest';
import { useInstall } from '@/lib/install';
import { IosInstallSteps } from './install-banner';

/** "Instalar app" del menú del personal: sigue disponible aunque se haya cerrado el banner. */
export function InstallMenuButton({ app }: { app: InstallableApp }) {
  const { mode, install } = useInstall(app);
  if (!mode) return null;

  const button = (
    <Button
      variant="ghost"
      size="sm"
      className="mt-1 w-full justify-start"
      onClick={mode === 'prompt' ? install : undefined}
    >
      <Download aria-hidden />
      Instalar app
    </Button>
  );
  if (mode === 'prompt') return button;
  return (
    <Dialog>
      <DialogTrigger asChild>{button}</DialogTrigger>
      <DialogContent title={`Instalar ${app.name}`}>
        <p className="mt-2 text-sm text-mute">
          <IosInstallSteps />
        </p>
      </DialogContent>
    </Dialog>
  );
}
