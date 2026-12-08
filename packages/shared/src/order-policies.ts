import { ItemStatus, OrderStatus, PaymentStatus, Role } from './enums';
import { canTransition } from './order-status';

/**
 * Reglas finas de la matriz de permisos (SPEC §5.2) para pedidos. Funciones puras: las usa la API
 * para autorizar y el panel para mostrar solo las acciones posibles.
 *
 * La nota 1 (el mozo solo opera sus mesas) depende de la mesa del pedido: ver `canOperateTable`
 * en `floor-policies.ts`, que la API aplica además de estas reglas por rol.
 */

const FLOOR_ROLES: readonly Role[] = [Role.ADMIN, Role.WAITER, Role.CASHIER];
const KITCHEN_ROLES: readonly Role[] = [Role.ADMIN, Role.COOK];

/** Quién puede llevar el pedido a cada estado (la cancelación va por `canCancelOrder`). */
const STATUS_ROLES: Record<OrderStatus, readonly Role[]> = {
  PENDING: [],
  CONFIRMED: FLOOR_ROLES,
  PREPARING: KITCHEN_ROLES,
  READY: KITCHEN_ROLES,
  DELIVERED: FLOOR_ROLES,
  CANCELLED: [],
};

export function canChangeStatus(role: Role, from: OrderStatus, to: OrderStatus): boolean {
  return canTransition(from, to) && STATUS_ROLES[to].includes(role);
}

/** Personal: antes de "preparando". Después, solo ADMIN (nota 3). */
export function canCancelOrder(role: Role, status: OrderStatus): boolean {
  if (!canTransition(status, OrderStatus.CANCELLED)) return false;
  if (role === Role.ADMIN) return true;
  if (role === Role.WAITER || role === Role.CASHIER) {
    return status === OrderStatus.PENDING || status === OrderStatus.CONFIRMED;
  }
  return false;
}

/** Modificar ítems: solo antes de que la cocina empiece (SPEC §6.5). */
export function canEditOrderItems(role: Role, status: OrderStatus): boolean {
  return (
    FLOOR_ROLES.includes(role) &&
    (status === OrderStatus.PENDING || status === OrderStatus.CONFIRMED)
  );
}

/** El cliente puede cancelar solo mientras está pendiente (nota 4). */
export function canCustomerCancel(status: OrderStatus): boolean {
  return status === OrderStatus.PENDING;
}

/** Próximos estados que `role` puede aplicar, en el orden del flujo. */
export function nextStatusesFor(role: Role, from: OrderStatus): OrderStatus[] {
  return Object.values(OrderStatus).filter((to) => canChangeStatus(role, from, to));
}

/** Registrar cobro: caja o admin, sobre un pedido no cancelado y todavía sin cobrar (RF-ORD-10). */
export function canRegisterPayment(
  role: Role,
  order: { status: OrderStatus; paymentStatus: PaymentStatus },
): boolean {
  return (
    (role === Role.ADMIN || role === Role.CASHIER) &&
    order.status !== OrderStatus.CANCELLED &&
    order.paymentStatus === PaymentStatus.UNPAID
  );
}

/** Estado por ítem: solo con el pedido en cocina. */
export function canChangeItemStatus(role: Role, orderStatus: OrderStatus): boolean {
  return (
    KITCHEN_ROLES.includes(role) &&
    (orderStatus === OrderStatus.CONFIRMED || orderStatus === OrderStatus.PREPARING)
  );
}

/**
 * Estado al que pasa el pedido después de tocar un ítem: todos listos → READY; alguno empezado con
 * el pedido confirmado → PREPARING. `null` = no cambia.
 */
export function nextOrderStatusFromItems(
  orderStatus: OrderStatus,
  items: readonly { status: ItemStatus }[],
): typeof OrderStatus.PREPARING | typeof OrderStatus.READY | null {
  if (items.length === 0) return null;
  if (items.every((i) => i.status === ItemStatus.READY)) return OrderStatus.READY;
  if (orderStatus === OrderStatus.CONFIRMED && items.some((i) => i.status !== ItemStatus.PENDING)) {
    return OrderStatus.PREPARING;
  }
  return null;
}
