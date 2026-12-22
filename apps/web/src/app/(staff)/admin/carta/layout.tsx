import type { Metadata } from 'next';
import { type ReactNode } from 'react';
import { CatalogTabs } from './catalog-tabs';
import { ProductDraftBanner } from './product-draft-banner';

export const metadata: Metadata = { title: 'Carta' };

export default function CatalogLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CatalogTabs />
      <ProductDraftBanner />
      <div data-page>{children}</div>
    </>
  );
}
