import type { Metadata } from 'next';
import { KDS_MANIFEST_PATH } from '@/lib/kds-manifest';
import { Kitchen } from './kitchen';

export const metadata: Metadata = {
  title: 'Cocina',
  // Instalable como app (PWA) solo desde acá: abre a pantalla completa en /cocina.
  manifest: KDS_MANIFEST_PATH,
  appleWebApp: { capable: true, title: 'Cocina', statusBarStyle: 'black-translucent' },
};

export default function Page() {
  return <Kitchen />;
}
