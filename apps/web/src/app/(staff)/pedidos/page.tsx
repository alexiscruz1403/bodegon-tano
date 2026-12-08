import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Loading } from '@/components/ui/states';
import { OrdersHistory } from './orders-history';

export const metadata: Metadata = { title: 'Pedidos' };

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <OrdersHistory />
    </Suspense>
  );
}
