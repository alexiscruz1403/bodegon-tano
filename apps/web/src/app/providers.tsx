'use client';

import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { type ReactNode, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { ConnectionBanner } from '@/components/offline/connection-banner';
import { UnsavedDialog } from '@/components/unsaved-dialog';
import { createQueryClient, persistOptions } from '@/lib/persistence';
import { applyTheme, readThemePref, useTheme } from '@/lib/theme';

/** Los avisos de arriba (la carta) no tapan el de conexión. */
const TOAST_TOP = 'calc(16px + var(--banner-h))';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  const { resolved } = useTheme();
  // El script inline ya puso data-theme; acá se alinea la meta theme-color con el modo guardado.
  useEffect(() => applyTheme(readThemePref()), []);
  return (
    <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
      <ConnectionBanner />
      {children}
      <UnsavedDialog />
      <Toaster
        theme={resolved}
        position="bottom-center"
        offset={{ top: TOAST_TOP }}
        mobileOffset={{ top: TOAST_TOP }}
        toastOptions={{ className: 'font-sans' }}
      />
    </PersistQueryClientProvider>
  );
}
