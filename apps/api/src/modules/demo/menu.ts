import { type Prisma } from '../../generated/prisma/client';
import { loadCatalog } from '../orders/catalog-loader';
import { type MenuItem } from './order-composer';
import { categoryId, roleOf } from './seed/catalog.data';

/** La carta de la sucursal con lo que hace falta para armar pedidos. Ignora categorías ajenas al seed. */
export async function loadMenu(
  db: Pick<Prisma.TransactionClient, 'product' | 'branchProductAvailability'>,
  restaurantId: string,
  branchId: string,
): Promise<MenuItem[]> {
  const products = await loadCatalog(db, restaurantId, branchId);
  return products.flatMap((p) => {
    const role = roleOf(p);
    return role ? [{ ...p, role, serves: p.categoryId === categoryId('pizzas') ? 2 : 1 }] : [];
  });
}
