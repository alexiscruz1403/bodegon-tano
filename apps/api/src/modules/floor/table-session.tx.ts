import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { type TableOwnership, TableStatus, canOperateTable, Role } from '@gastro/shared';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { type Prisma } from '../../generated/prisma/client';

/**
 * Operaciones sobre sesiones de mesa que corren dentro de una transacción ajena. Son funciones (no
 * un provider) para que pedidos y salón las compartan sin dependencias circulares entre módulos.
 */

type Tx = Prisma.TransactionClient;

export const NOT_YOUR_TABLE = 'Esta mesa la atiende otro mozo. Pedile a caja que te la asigne.';

export interface LockedTable extends TableOwnership {
  id: string;
  branchId: string;
  label: string;
  areaId: string;
  sessionId: string | null;
}

/**
 * Bloquea la fila de la mesa hasta el final de la transacción (`FOR UPDATE`): serializa aperturas,
 * cierres y transferencias concurrentes sobre la misma mesa.
 */
export async function lockTable(tx: Tx, tableId: string): Promise<LockedTable> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM tables WHERE id = ${tableId}::uuid AND is_active FOR UPDATE`;
  if (rows.length === 0) throw new NotFoundException('Mesa inexistente.');
  const table = await tx.table.findUniqueOrThrow({
    where: { id: tableId },
    select: {
      id: true,
      branchId: true,
      areaId: true,
      label: true,
      status: true,
      assignedWaiterId: true,
      sessions: {
        where: { closedAt: null },
        select: { id: true, waiterId: true },
        take: 1,
      },
    },
  });
  const session = table.sessions[0] ?? null;
  return {
    id: table.id,
    branchId: table.branchId,
    areaId: table.areaId,
    label: table.label,
    status: table.status,
    assignedWaiterId: table.assignedWaiterId,
    sessionId: session?.id ?? null,
    sessionWaiterId: session?.waiterId ?? null,
  };
}

/** Nota 1 de la matriz: el mozo solo opera sus mesas (o una libre sin dueño). */
export function assertCanOperate(user: RequestUser, table: TableOwnership): void {
  if (!canOperateTable({ id: user.sub, role: user.role }, table)) {
    throw new ForbiddenException(NOT_YOUR_TABLE);
  }
}

export interface EnsuredSession {
  sessionId: string;
  waiterId: string | null;
  /** true si la sesión se abrió ahora (hay que avisar `table.session_opened`). */
  opened: boolean;
}

/**
 * Devuelve la sesión abierta de la mesa o la abre (mesa → OCCUPIED). Un pedido QR desde una mesa
 * libre o reservada abre la sesión solo (SPEC §6.4). Requiere la mesa bloqueada con `lockTable`.
 */
export async function ensureOpenSession(
  tx: Tx,
  table: LockedTable,
  opts: { waiterId?: string | null; guests?: number | null } = {},
): Promise<EnsuredSession> {
  if (table.sessionId) {
    return { sessionId: table.sessionId, waiterId: table.sessionWaiterId, opened: false };
  }
  const waiterId = opts.waiterId ?? table.assignedWaiterId ?? null;
  const session = await tx.tableSession.create({
    data: { tableId: table.id, waiterId, guests: opts.guests ?? null },
    select: { id: true },
  });
  await tx.table.update({
    where: { id: table.id },
    data: { status: TableStatus.OCCUPIED },
  });
  table.sessionId = session.id;
  table.sessionWaiterId = waiterId;
  table.status = TableStatus.OCCUPIED;
  return { sessionId: session.id, waiterId, opened: true };
}

/** El mozo que abre o toma una mesa sin dueño queda como su mozo (nota 2). */
export function waiterFor(user: RequestUser, requested?: string | null): string | null {
  if (requested) return requested;
  return user.role === Role.WAITER ? user.sub : null;
}

/** Dueños de la mesa sin bloquearla (para validar acciones sobre pedidos). */
export async function tableOwnership(
  db: Pick<Tx, 'table'>,
  tableId: string,
): Promise<TableOwnership | null> {
  const table = await db.table.findUnique({
    where: { id: tableId },
    select: {
      status: true,
      assignedWaiterId: true,
      sessions: { where: { closedAt: null }, select: { waiterId: true }, take: 1 },
    },
  });
  if (!table) return null;
  return {
    status: table.status,
    assignedWaiterId: table.assignedWaiterId,
    sessionWaiterId: table.sessions[0]?.waiterId ?? null,
  };
}
