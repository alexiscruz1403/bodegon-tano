import { type PrismaService } from '../prisma/prisma.service';

/**
 * Disponibilidad por sucursal (SPEC §7.2, `branch_product_availability`): si no hay fila para el
 * producto vale la global (`products.is_available`).
 */
export async function branchAvailability(
  prisma: Pick<PrismaService, 'branchProductAvailability'>,
  branchId: string,
): Promise<(productId: string, global: boolean) => boolean> {
  const rows = await prisma.branchProductAvailability.findMany({
    where: { branchId },
    select: { productId: true, isAvailable: true },
  });
  const overrides = new Map(rows.map((r) => [r.productId, r.isAvailable]));
  return (productId, global) => overrides.get(productId) ?? global;
}
