import { STAFF_APP_ICONS, manifestResponse, staffManifest } from '@/lib/app-manifest';

/** Manifest de la app de cada rol: /apps/caja/app.webmanifest. */
export const dynamic = 'force-static';

export function generateStaticParams() {
  return STAFF_APP_ICONS.map((app) => ({ app }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ app: string }> }) {
  return manifestResponse(staffManifest((await params).app));
}
