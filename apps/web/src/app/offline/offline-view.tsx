'use client';

import { WifiOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { checkConnection, useOnline } from '@/lib/connectivity';

export function OfflineView() {
  const online = useOnline();
  const wasOffline = useRef(false);

  useEffect(() => {
    void checkConnection();
  }, []);

  // La dirección sigue siendo la de la pantalla pedida: al volver la conexión, se abre.
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current) window.location.reload();
  }, [online]);

  return (
    <main className="grid min-h-[calc(100dvh-var(--banner-h))] place-items-center px-6 text-center">
      <div>
        <span className="mx-auto mb-3 grid size-12 place-items-center rounded-xl bg-sunk text-mute">
          <WifiOff className="size-5" aria-hidden />
        </span>
        <h1 className="mb-1.5 text-xl">Esta pantalla no está guardada</h1>
        <p className="mb-5 max-w-[38ch] text-sm text-mute">
          Se abre sola cuando vuelva la conexión. Las que ya usaste en este dispositivo siguen
          funcionando.
        </p>
        <Button variant="secondary" onClick={() => window.history.back()}>
          Volver
        </Button>
      </div>
    </main>
  );
}
