import type { MetadataRoute } from 'next';

export const KDS_ICON_SIZES = [192, 512] as const;
export const KDS_MANIFEST_PATH = '/kds.webmanifest';

/**
 * Manifest de la pantalla de cocina instalable (etapa 6). Se enlaza solo desde /cocina para que
 * la carta pública no ofrezca instalar "Cocina". Abre a pantalla completa, sin barra.
 */
export function kdsManifest(): MetadataRoute.Manifest {
  return {
    id: '/cocina',
    name: 'Mise Cocina',
    short_name: 'Cocina',
    description: 'Pantalla de cocina: pedidos en tiempo real.',
    start_url: '/cocina',
    scope: '/',
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    orientation: 'landscape',
    background_color: '#0f0f0f',
    theme_color: '#0f0f0f',
    lang: 'es-AR',
    icons: KDS_ICON_SIZES.flatMap((s) => [
      { src: `/kds-icon/${s}`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any' as const },
      {
        src: `/kds-icon/${s}-maskable`,
        sizes: `${s}x${s}`,
        type: 'image/png',
        purpose: 'maskable' as const,
      },
    ]),
  };
}
