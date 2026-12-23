import { branchAvailability } from '../../common/branch-availability';
import { money } from '../../common/money';
import { type Prisma } from '../../generated/prisma/client';
import { type CatalogProduct } from './order-pricing';

export interface LoadedProduct extends CatalogProduct {
  categoryId: string;
}

/** Productos activos con sus precios y la disponibilidad de la sucursal; todos si no hay `ids`. */
export async function loadCatalog(
  db: Pick<Prisma.TransactionClient, 'product' | 'branchProductAvailability'>,
  restaurantId: string,
  branchId: string,
  ids?: string[],
): Promise<LoadedProduct[]> {
  const available = await branchAvailability(db, branchId);
  const rows = await db.product.findMany({
    where: {
      restaurantId,
      isActive: true,
      ...(ids ? { id: { in: ids } } : { category: { isActive: true } }),
    },
    include: {
      variants: { where: { isActive: true } },
      modifierGroups: { include: { group: { include: { options: true } } } },
    },
  });
  return rows.map((p) => ({
    id: p.id,
    categoryId: p.categoryId,
    name: p.name,
    prepTimeMinutes: p.prepTimeMinutes,
    basePrice: money(p.basePrice),
    isAvailable: available(p.id, p.isAvailable),
    variants: p.variants.map((v) => ({
      id: v.id,
      name: v.name,
      price: money(v.price),
      isDefault: v.isDefault,
    })),
    modifierGroups: p.modifierGroups.map(({ group: g }) => ({
      id: g.id,
      name: g.name,
      minSelect: g.minSelect,
      maxSelect: g.maxSelect,
      options: g.options.map((opt) => ({
        id: opt.id,
        name: opt.name,
        priceDelta: money(opt.priceDelta),
        isAvailable: opt.isAvailable,
      })),
    })),
  }));
}
