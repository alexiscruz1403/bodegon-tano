import type { Metadata } from 'next';
import { AreasList } from './areas-list';

export const metadata: Metadata = { title: 'Salones y mesas' };

export default function Page() {
  return <AreasList />;
}
