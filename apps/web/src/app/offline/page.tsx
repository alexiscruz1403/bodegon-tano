import type { Metadata } from 'next';
import { OfflineView } from './offline-view';

export const metadata: Metadata = { title: 'Sin conexión', robots: { index: false } };

/** La sirve el service worker cuando no hay conexión ni copia guardada de la pantalla pedida. */
export default function OfflinePage() {
  return <OfflineView />;
}
