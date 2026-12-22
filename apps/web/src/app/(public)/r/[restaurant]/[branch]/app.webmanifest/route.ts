import { type PublicMenu } from '@gastro/shared';
import { branchManifest, manifestResponse } from '@/lib/app-manifest';
import { fetchPublic } from '@/lib/server-api';

type Params = Promise<{ restaurant: string; branch: string }>;

/** Manifest de la carta de una sucursal. */
export async function GET(_req: Request, { params }: { params: Params }) {
  const { restaurant, branch } = await params;
  const menu = await fetchPublic<PublicMenu>(
    `/restaurants/${encodeURIComponent(restaurant)}/branches/${encodeURIComponent(branch)}/menu`,
  );
  return manifestResponse(menu && branchManifest(menu));
}
