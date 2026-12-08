import { kdsManifest } from '@/lib/kds-manifest';

export const dynamic = 'force-static';

export function GET() {
  return new Response(JSON.stringify(kdsManifest()), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
}
