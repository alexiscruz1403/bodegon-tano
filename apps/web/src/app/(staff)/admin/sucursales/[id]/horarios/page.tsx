import type { Metadata } from 'next';
import { HoursEditor } from './hours-editor';

export const metadata: Metadata = { title: 'Horarios y cierres' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HoursEditor branchId={id} />;
}
