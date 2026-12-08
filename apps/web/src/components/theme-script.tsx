'use client';

import { THEME_INIT_SCRIPT } from '@/lib/theme';

/**
 * Aplica el modo guardado durante el parseo del HTML, antes del primer pintado.
 * En el cliente se marca text/plain: el script ya corrió y React no debe volver a ejecutarlo
 * (ni avisar por renderizar un <script>); la diferencia de atributo se ignora al hidratar.
 */
export function ThemeScript() {
  return (
    <script
      type={typeof window === 'undefined' ? undefined : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
    />
  );
}
