import { OrderStatus, Role, TableStatus } from './enums';
import { isFinalStatus } from './order-status';

/**
 * Reglas finas del salón (SPEC §5.2, notas 1 y 2; §6.4). Funciones puras: la API las usa para
 * autorizar y el panel para mostrar solo las acciones posibles.
 */

export interface FloorActor {
  id: string;
  role: Role;
}

/** Lo mínimo de una mesa para decidir permisos. */
export interface TableOwnership {
  status: TableStatus;
  assignedWaiterId: string | null;
  sessionWaiterId: string | null;
}

/** La mesa es "del mozo" si la tiene asignada o atiende la sesión abierta. */
export function isWaiterTable(waiterId: string, table: TableOwnership): boolean {
  return table.assignedWaiterId === waiterId || table.sessionWaiterId === waiterId;
}

/** Una mesa sin mozo y sin sesión de otro la puede tomar cualquier mozo (nota 2). */
export function isUnclaimed(table: TableOwnership): boolean {
  return table.assignedWaiterId === null && table.sessionWaiterId === null;
}

/**
 * Operar la mesa (estado, abrir/cerrar, transferir, pedidos): ADMIN y CASHIER siempre; el mozo en
 * sus mesas (nota 1) o en una libre sin dueño, que pasa a ser suya (nota 2).
 */
export function canOperateTable(actor: FloorActor, table: TableOwnership): boolean {
  if (actor.role === Role.ADMIN || actor.role === Role.CASHIER) return true;
  if (actor.role !== Role.WAITER) return false;
  return isWaiterTable(actor.id, table) || isUnclaimed(table);
}

/** Asignar mozo: ADMIN y CASHIER a cualquiera; el mozo solo se toma a sí mismo una mesa sin dueño. */
export function canAssignWaiter(
  actor: FloorActor,
  table: TableOwnership,
  waiterId: string | null,
): boolean {
  if (actor.role === Role.ADMIN || actor.role === Role.CASHIER) return true;
  if (actor.role !== Role.WAITER) return false;
  return waiterId === actor.id && (isUnclaimed(table) || isWaiterTable(actor.id, table));
}

/** Pedidos que impiden cerrar la mesa: los que no se entregaron ni se cancelaron. */
export function closeBlockers<T extends { status: OrderStatus }>(orders: readonly T[]): T[] {
  return orders.filter((o) => !isFinalStatus(o.status));
}

/** Destino válido de una transferencia: una mesa libre (SPEC §6.4). */
export function canTransferTo(target: { status: TableStatus }): boolean {
  return target.status === TableStatus.AVAILABLE;
}

/** Pedidos que se pueden mover: los que siguen en curso o ya entregados, no los cancelados. */
export function isTransferable(status: OrderStatus): boolean {
  return status !== OrderStatus.CANCELLED;
}
