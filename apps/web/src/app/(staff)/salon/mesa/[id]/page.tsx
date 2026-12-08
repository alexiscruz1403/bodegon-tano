import type { Metadata } from 'next';
import { TablePage } from './table-page';

export const metadata: Metadata = { title: 'Mesa' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TablePage id={(await params).id} />;
}
