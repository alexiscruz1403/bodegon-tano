import { type PickupBoardScreen } from '@gastro/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fetchPublic } from '@/lib/server-api';
import { PickupBoardView } from './pickup-board';

type Params = Promise<{ restaurant: string; branch: string }>;

export const metadata: Metadata = { title: 'Pedidos para retirar', robots: { index: false } };

/** Pantalla de retiro para la TV del mostrador (RF-TRK-02). Pública: solo números. */
export default async function Page({ params }: { params: Params }) {
  const { restaurant, branch } = await params;
  // Sin caché: la TV arranca con el estado real y después la actualiza el socket.
  const board = await fetchPublic<PickupBoardScreen>(
    `/restaurants/${encodeURIComponent(restaurant)}/branches/${encodeURIComponent(branch)}/pickup-board`,
    0,
  );
  if (!board) notFound();
  return <PickupBoardView restaurant={restaurant} branch={branch} initial={board} />;
}
