'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { UnsavedDialog } from '@/components/unsaved-dialog';
import { applyTheme, readThemePref, useTheme } from '@/lib/theme';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  const { resolved } = useTheme();
  // El script inline ya puso data-theme; acá se alinea la meta theme-color con el modo guardado.
  useEffect(() => applyTheme(readThemePref()), []);
  return (
    <QueryClientProvider client={client}>
      {children}
      <UnsavedDialog />
      <Toaster
        theme={resolved}
        position="bottom-center"
        toastOptions={{ className: 'font-sans' }}
      />
    </QueryClientProvider>
  );
}
