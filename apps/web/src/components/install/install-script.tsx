'use client';

import { INSTALL_INIT_SCRIPT } from '@/lib/install';

/** Captura el evento de instalación desde el parseo del HTML. Ver ThemeScript por el `type`. */
export function InstallScript() {
  return (
    <script
      type={typeof window === 'undefined' ? undefined : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: INSTALL_INIT_SCRIPT }}
    />
  );
}
