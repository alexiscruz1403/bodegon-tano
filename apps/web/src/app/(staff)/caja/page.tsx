import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Cashier } from './cashier';

export const metadata: Metadata = { title: 'Caja' };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Cashier />
    </Suspense>
  );
}
