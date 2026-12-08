import type { Metadata } from 'next';
import { BranchesList } from './branches-list';

export const metadata: Metadata = { title: 'Sucursales' };

export default function Page() {
  return <BranchesList />;
}
