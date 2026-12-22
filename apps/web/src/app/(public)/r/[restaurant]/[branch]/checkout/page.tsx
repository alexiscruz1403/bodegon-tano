import { type PublicMenu } from '@gastro/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppHead } from '@/components/install/app-head';
import { branchApp } from '@/lib/app-manifest';
import { fetchPublic } from '@/lib/server-api';
import { CheckoutForm } from './checkout-form';

type Params = Promise<{ restaurant: string; branch: string }>;

export const metadata: Metadata = { title: 'Confirmar pedido', robots: { index: false } };

/** Checkout: el carrito se vuelve a cotizar con la carta actual antes de enviarlo. */
export default async function Page({ params }: { params: Params }) {
  const { restaurant, branch } = await params;
  const menu = await fetchPublic<PublicMenu>(
    `/restaurants/${encodeURIComponent(restaurant)}/branches/${encodeURIComponent(branch)}/menu`,
  );
  if (!menu) notFound();
  return (
    <>
      <AppHead app={branchApp(menu)} />
      <CheckoutForm menu={menu} />
    </>
  );
}
