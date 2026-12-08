import type { Metadata } from 'next';
import { QrGrid } from './qr-grid';

export const metadata: Metadata = { title: 'QR de las mesas' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QrGrid areaId={id} />;
}
