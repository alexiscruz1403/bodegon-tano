import { ImageResponse } from 'next/og';
import { BrandIcon } from '@/lib/brand-icon';
import { KDS_ICON_SIZES } from '@/lib/kds-manifest';

/** Íconos de la PWA de cocina: /kds-icon/192, /kds-icon/512 y /kds-icon/512-maskable. */
export const dynamic = 'force-static';

export function generateStaticParams() {
  return KDS_ICON_SIZES.flatMap((s) => [{ size: String(s) }, { size: `${s}-maskable` }]);
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const maskable = raw.endsWith('-maskable');
  const size = Number(raw.replace('-maskable', ''));
  if (!(KDS_ICON_SIZES as readonly number[]).includes(size)) {
    return new Response('Not found', { status: 404 });
  }
  return new ImageResponse(<BrandIcon size={size} maskable={maskable} />, {
    width: size,
    height: size,
  });
}
