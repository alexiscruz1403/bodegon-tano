import type { Metadata } from 'next';
import { TableOrder } from './table-order';

export const metadata: Metadata = { title: 'Pedido para la mesa' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TableOrder id={(await params).id} />;
}
