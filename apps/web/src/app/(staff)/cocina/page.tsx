import type { Metadata } from 'next';
import { Kitchen } from './kitchen';

export const metadata: Metadata = { title: 'Cocina' };

export default function Page() {
  return <Kitchen />;
}
