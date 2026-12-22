import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListSkeleton } from '@/components/ui/skeleton';
import { OrdersHistory } from './orders-history';

export const metadata: Metadata = { title: 'Pedidos' };

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <OrdersHistory />
    </Suspense>
  );
}
