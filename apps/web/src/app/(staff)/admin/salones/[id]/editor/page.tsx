import type { Metadata } from 'next';
import { FloorEditor } from './floor-editor';

export const metadata: Metadata = { title: 'Editor de plano' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FloorEditor areaId={id} />;
}
