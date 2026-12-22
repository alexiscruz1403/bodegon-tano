import { ImageResponse } from 'next/og';
import { APP_ICON_IDS, APP_ICON_SIZES, type AppIconId } from '@/lib/app-manifest';
import { BrandIcon } from '@/lib/brand-icon';

/** Íconos de las apps instalables: /app-icon/caja/192 y /app-icon/caja/512-maskable. */
export const dynamic = 'force-static';

export function generateStaticParams() {
  return APP_ICON_IDS.flatMap((app) =>
    APP_ICON_SIZES.flatMap((s) => [
      { app, size: String(s) },
      { app, size: `${s}-maskable` },
    ]),
  );
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ app: string; size: string }> },
) {
  const { app, size: raw } = await params;
  const maskable = raw.endsWith('-maskable');
  const size = Number(raw.replace('-maskable', ''));
  if (
    !(APP_ICON_IDS as readonly string[]).includes(app) ||
    !(APP_ICON_SIZES as readonly number[]).includes(size)
  ) {
    return new Response('Not found', { status: 404 });
  }
  return new ImageResponse(<BrandIcon size={size} maskable={maskable} icon={app as AppIconId} />, {
    width: size,
    height: size,
  });
}
