import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type AreaInput,
  type AreaUpdate,
  type DiningArea,
  type DiningTable,
  type FloorEvent,
  type LayoutInput,
  OrderStatus,
  RealtimeEvent,
  Role,
  type StaffRef,
  type TableInput,
  TableStatus,
  type TableStatusInput,
  type TableUpdate,
  canAssignWaiter,
  tableMenuPath,
} from '@gastro/shared';
import * as QRCode from 'qrcode';
import { BranchAccessService } from '../../common/branch-access.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FLOOR_DOMAIN_EVENT, type FloorDomainEvent } from './floor-events';
import { compareLabels, renderQrSheet } from './qr-sheet';
import { NOT_YOUR_TABLE, assertCanOperate, lockTable } from './table-session.tx';

/** 16 caracteres base64url: imposible de adivinar y corto para el QR. */
export function newQrToken(): string {
  return randomBytes(12).toString('base64url');
}

const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, 'es', { numeric: true });

export const tableSelect = {
  id: true,
  areaId: true,
  label: true,
  capacity: true,
  shape: true,
  status: true,
  qrToken: true,
  posX: true,
  posY: true,
  width: true,
  height: true,
  rotation: true,
  assignedWaiter: { select: { id: true, fullName: true } },
  sessions: {
    where: { closedAt: null },
    take: 1,
    select: {
      id: true,
      guests: true,
      openedAt: true,
      waiter: { select: { id: true, fullName: true } },
      orders: { select: { status: true } },
    },
  },
} satisfies Prisma.TableSelect;

type TableRow = Prisma.TableGetPayload<{ select: typeof tableSelect }>;

export function toDiningTable(t: TableRow): DiningTable {
  const { sessions, ...rest } = t;
  const s = sessions[0];
  return {
    ...rest,
    session: s
      ? {
          id: s.id,
          guests: s.guests,
          openedAt: s.openedAt.toISOString(),
          waiter: s.waiter,
          pendingCount: s.orders.filter((o) => o.status === OrderStatus.PENDING).length,
          readyCount: s.orders.filter((o) => o.status === OrderStatus.READY).length,
        }
      : null,
  };
}

const LABEL_TAKEN = 'Ya hay una mesa con ese número en la sucursal.';
const AREA_OCCUPIED = 'El salón tiene mesas ocupadas. Cerralas antes de desactivarlo.';

/** Salones, mesas, plano, estado de mesa, mozo asignado y QR (SPEC §9.4). */
@Injectable()
export class FloorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly branchAccess: BranchAccessService,
    private readonly events: EventEmitter2,
  ) {}

  // ── Salones ───────────────────────────────────────────────────────────

  /** Plano de la sucursal. `includeInactive` es para la administración de salones. */
  async areas(user: RequestUser, branchId: string, includeInactive = false): Promise<DiningArea[]> {
    const areas = await this.prisma.diningArea.findMany({
      where: {
        branchId,
        ...(includeInactive && user.role === Role.ADMIN ? {} : { isActive: true }),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { tables: { where: { isActive: true }, select: tableSelect } },
    });
    return areas.map((a) => ({
      id: a.id,
      name: a.name,
      sortOrder: a.sortOrder,
      width: a.width,
      height: a.height,
      isActive: a.isActive,
      tables: a.tables.map(toDiningTable).sort(byLabel),
    }));
  }

  async createArea(user: RequestUser, branchId: string, dto: AreaInput): Promise<DiningArea> {
    const last = await this.prisma.diningArea.aggregate({
      where: { branchId },
      _max: { sortOrder: true },
    });
    const area = await this.prisma.diningArea.create({
      data: {
        branchId,
        name: dto.name,
        isActive: dto.isActive ?? true,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
    });
    this.publish(RealtimeEvent.TABLE_UPDATED, branchId, []);
    return { ...this.areaView(area), tables: [] };
  }

  async updateArea(user: RequestUser, areaId: string, dto: AreaUpdate): Promise<DiningArea> {
    const area = await this.findArea(user, areaId, true);
    if (dto.isActive === false && area.isActive) await this.assertNoOccupied(areaId);
    await this.prisma.diningArea.update({ where: { id: areaId }, data: dto });
    this.publish(RealtimeEvent.TABLE_UPDATED, area.branchId, []);
    const areas = await this.areas(user, area.branchId, true);
    return areas.find((a) => a.id === areaId)!;
  }

  /** Baja lógica del salón: sus mesas dejan de verse en el plano. */
  async removeArea(user: RequestUser, areaId: string): Promise<void> {
    const area = await this.findArea(user, areaId, true);
    await this.assertNoOccupied(areaId);
    await this.prisma.diningArea.update({ where: { id: areaId }, data: { isActive: false } });
    this.publish(RealtimeEvent.TABLE_UPDATED, area.branchId, []);
  }

  /**
   * Guarda el plano entero del salón en una transacción: actualiza, crea (o reactiva por número) y
   * da de baja las mesas que ya no están. Los números se renombran en dos pasos para permitir
   * intercambios (12 ↔ 14) sin chocar con el índice único.
   */
  async saveLayout(user: RequestUser, areaId: string, dto: LayoutInput): Promise<DiningArea> {
    const area = await this.findArea(user, areaId);
    const targetAreas = new Set(dto.tables.map((t) => t.areaId).filter(Boolean) as string[]);
    if (targetAreas.size > 0) {
      const valid = await this.prisma.diningArea.count({
        where: { id: { in: [...targetAreas] }, branchId: area.branchId, isActive: true },
      });
      if (valid !== targetAreas.size) throw new BadRequestException('Salón de destino inválido.');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.table.findMany({
          where: { areaId, isActive: true },
          select: { id: true, label: true, status: true },
        });
        const currentIds = new Set(current.map((t) => t.id));
        const keptIds = new Set(dto.tables.flatMap((t) => (t.id ? [t.id] : [])));
        for (const id of keptIds) {
          if (!currentIds.has(id))
            throw new BadRequestException('Hay mesas que no son de este salón.');
        }

        const removed = current.filter((t) => !keptIds.has(t.id));
        const busy = removed.find((t) => t.status === TableStatus.OCCUPIED);
        if (busy) {
          throw new ConflictException(
            `La mesa ${busy.label} está ocupada. Cerrala antes de quitarla del plano.`,
          );
        }
        if (removed.length > 0) {
          await tx.table.updateMany({
            where: { id: { in: removed.map((t) => t.id) } },
            data: { isActive: false },
          });
        }

        // Paso 1: números temporales para las mesas que se conservan.
        for (const id of keptIds) {
          await tx.table.update({ where: { id }, data: { label: `~${id.slice(0, 18)}` } });
        }

        for (const t of dto.tables) {
          const { id, areaId: moveTo, ...fields } = t;
          const data = { ...fields, areaId: moveTo ?? areaId };
          if (id) {
            await tx.table.update({ where: { id }, data });
            continue;
          }
          const old = await tx.table.findUnique({
            where: { branchId_label: { branchId: area.branchId, label: t.label } },
            select: { id: true, isActive: true },
          });
          if (old?.isActive)
            throw new ConflictException(`La mesa ${t.label} ya existe en otro salón.`);
          if (old) {
            await tx.table.update({
              where: { id: old.id },
              data: {
                ...data,
                isActive: true,
                status: TableStatus.AVAILABLE,
                assignedWaiterId: null,
              },
            });
          } else {
            await tx.table.create({
              data: { ...data, branchId: area.branchId, qrToken: newQrToken() },
            });
          }
        }
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(LABEL_TAKEN);
      throw error;
    }
    this.publish(RealtimeEvent.TABLE_UPDATED, area.branchId, []);
    const areas = await this.areas(user, area.branchId, true);
    return areas.find((a) => a.id === areaId)!;
  }

  // ── Mesas ─────────────────────────────────────────────────────────────

  /** Si existía una mesa dada de baja con el mismo número, se reactiva (conserva su QR). */
  async createTable(user: RequestUser, areaId: string, dto: TableInput): Promise<DiningTable> {
    const area = await this.findArea(user, areaId);
    const existing = await this.prisma.table.findUnique({
      where: { branchId_label: { branchId: area.branchId, label: dto.label } },
    });
    if (existing?.isActive) throw new ConflictException(LABEL_TAKEN);
    let table: TableRow;
    if (existing) {
      table = await this.prisma.table.update({
        where: { id: existing.id },
        data: { ...dto, areaId, isActive: true, status: TableStatus.AVAILABLE },
        select: tableSelect,
      });
    } else {
      try {
        table = await this.prisma.table.create({
          data: { ...dto, areaId, branchId: area.branchId, qrToken: newQrToken() },
          select: tableSelect,
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw new ConflictException(LABEL_TAKEN);
        throw error;
      }
    }
    this.publish(RealtimeEvent.TABLE_UPDATED, area.branchId, [table.id]);
    return toDiningTable(table);
  }

  async updateTable(user: RequestUser, tableId: string, dto: TableUpdate): Promise<DiningTable> {
    const found = await this.findTable(user, tableId);
    try {
      const table = await this.prisma.table.update({
        where: { id: tableId },
        data: dto,
        select: tableSelect,
      });
      this.publish(RealtimeEvent.TABLE_UPDATED, found.branchId, [tableId]);
      return toDiningTable(table);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(LABEL_TAKEN);
      throw error;
    }
  }

  /** Baja lógica: los pedidos viejos siguen apuntando a la mesa. */
  async removeTable(user: RequestUser, tableId: string): Promise<void> {
    const table = await this.findTable(user, tableId);
    if (table.status === TableStatus.OCCUPIED) {
      throw new ConflictException('La mesa está ocupada. Cerrala antes de darla de baja.');
    }
    await this.prisma.table.update({ where: { id: tableId }, data: { isActive: false } });
    this.publish(RealtimeEvent.TABLE_UPDATED, table.branchId, [tableId]);
  }

  /** Reservar o liberar una mesa sin sesión. */
  async setStatus(user: RequestUser, tableId: string, dto: TableStatusInput): Promise<DiningTable> {
    const found = await this.findTable(user, tableId);
    await this.branchAccess.assert(user, found.branchId);
    await this.prisma.$transaction(async (tx) => {
      const table = await lockTable(tx, tableId);
      assertCanOperate(user, table);
      if (table.status === TableStatus.OCCUPIED) {
        throw new ConflictException('La mesa está ocupada: cerrala o transferila primero.');
      }
      await tx.table.update({ where: { id: tableId }, data: { status: dto.status } });
    });
    this.publish(RealtimeEvent.TABLE_UPDATED, found.branchId, [tableId]);
    return this.table(tableId);
  }

  /** Asigna (o quita) el mozo de la mesa y de su sesión abierta. */
  async assignWaiter(
    user: RequestUser,
    tableId: string,
    waiterId: string | null,
  ): Promise<DiningTable> {
    const found = await this.findTable(user, tableId);
    await this.branchAccess.assert(user, found.branchId);
    if (waiterId) await this.assertWaiter(found.branchId, waiterId);
    await this.prisma.$transaction(async (tx) => {
      const table = await lockTable(tx, tableId);
      if (!canAssignWaiter({ id: user.sub, role: user.role }, table, waiterId)) {
        throw new ForbiddenException(
          user.role === Role.WAITER && waiterId !== user.sub
            ? 'Asignar una mesa a otro mozo es de caja o administración.'
            : NOT_YOUR_TABLE,
        );
      }
      await tx.table.update({ where: { id: tableId }, data: { assignedWaiterId: waiterId } });
      if (table.sessionId) {
        await tx.tableSession.update({ where: { id: table.sessionId }, data: { waiterId } });
      }
    });
    this.publish(RealtimeEvent.TABLE_UPDATED, found.branchId, [tableId]);
    return this.table(tableId);
  }

  /** Mozos activos de la sucursal, para asignar mesas. */
  async waiters(user: RequestUser, branchId: string): Promise<StaffRef[]> {
    return this.prisma.user.findMany({
      where: {
        restaurantId: user.restaurantId,
        role: Role.WAITER,
        isActive: true,
        branches: { some: { branchId } },
      },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
    });
  }

  /** Invalida el QR impreso (por ejemplo, si se lo llevaron). */
  async regenerateQr(user: RequestUser, tableId: string): Promise<DiningTable> {
    await this.findTable(user, tableId);
    const table = await this.prisma.table.update({
      where: { id: tableId },
      data: { qrToken: newQrToken() },
      select: tableSelect,
    });
    return toDiningTable(table);
  }

  async qr(
    user: RequestUser,
    tableId: string,
    format: 'svg' | 'png',
  ): Promise<{ label: string; body: string | Buffer }> {
    const table = await this.findTable(user, tableId);
    const url = this.tableMenuUrl(table.qrToken);
    const options = { errorCorrectionLevel: 'M' as const, margin: 2 };
    const body =
      format === 'svg'
        ? await QRCode.toString(url, { ...options, type: 'svg' })
        : await QRCode.toBuffer(url, { ...options, type: 'png', width: 1024 });
    return { label: table.label, body };
  }

  /**
   * PDF imprimible con los QR de todas las mesas activas de la sucursal, o de un salón.
   * La guard global ya validó la sucursal; el salón tiene que ser de esa sucursal.
   */
  async qrSheet(branchId: string, areaId?: string): Promise<{ filename: string; body: Buffer }> {
    const branch = await this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { slug: true, restaurant: { select: { name: true } } },
    });
    const areas = await this.prisma.diningArea.findMany({
      where: { branchId, isActive: true, ...(areaId ? { id: areaId } : {}) },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        name: true,
        tables: { where: { isActive: true }, select: { label: true, qrToken: true } },
      },
    });
    if (areaId && areas.length === 0) throw new NotFoundException('Salón inexistente.');
    const tables = areas.flatMap((area) =>
      [...area.tables]
        .sort((a, b) => compareLabels(a.label, b.label))
        .map((t) => ({ label: t.label, areaName: area.name, url: this.tableMenuUrl(t.qrToken) })),
    );
    const body = await renderQrSheet(branch.restaurant.name, tables);
    const suffix = areaId ? `-${areas[0]!.name}` : '';
    const filename = `qr-mesas-${branch.slug}${suffix}`
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^\w-]+/g, '_')
      .toLowerCase();
    return { filename: `${filename}.pdf`, body };
  }

  // ── Auxiliares ────────────────────────────────────────────────────────

  /** URL pública de la carta de una mesa (la que codifica el QR). */
  private tableMenuUrl(qrToken: string): string {
    return new URL(
      tableMenuPath(qrToken),
      this.config.get('PUBLIC_WEB_URL', { infer: true }),
    ).toString();
  }

  private async table(tableId: string): Promise<DiningTable> {
    const table = await this.prisma.table.findUniqueOrThrow({
      where: { id: tableId },
      select: tableSelect,
    });
    return toDiningTable(table);
  }

  private async findArea(user: RequestUser, areaId: string, includeInactive = false) {
    const area = await this.prisma.diningArea.findFirst({
      where: {
        id: areaId,
        ...(includeInactive ? {} : { isActive: true }),
        branch: { restaurantId: user.restaurantId },
      },
    });
    if (!area) throw new NotFoundException('Salón inexistente.');
    await this.branchAccess.assert(user, area.branchId);
    return area;
  }

  private async findTable(user: RequestUser, tableId: string) {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, isActive: true, branch: { restaurantId: user.restaurantId } },
    });
    if (!table) throw new NotFoundException('Mesa inexistente.');
    return table;
  }

  private async assertNoOccupied(areaId: string): Promise<void> {
    const occupied = await this.prisma.table.count({
      where: { areaId, isActive: true, status: TableStatus.OCCUPIED },
    });
    if (occupied > 0) throw new ConflictException(AREA_OCCUPIED);
  }

  private async assertWaiter(branchId: string, waiterId: string): Promise<void> {
    const waiter = await this.prisma.user.findFirst({
      where: {
        id: waiterId,
        role: Role.WAITER,
        isActive: true,
        branches: { some: { branchId } },
      },
      select: { id: true },
    });
    if (!waiter) throw new BadRequestException('Ese mozo no trabaja en esta sucursal.');
  }

  private areaView(a: {
    id: string;
    name: string;
    sortOrder: number;
    width: number;
    height: number;
    isActive: boolean;
  }) {
    return {
      id: a.id,
      name: a.name,
      sortOrder: a.sortOrder,
      width: a.width,
      height: a.height,
      isActive: a.isActive,
    };
  }

  private publish(event: FloorEvent, branchId: string, tableIds: string[]): void {
    const payload: FloorDomainEvent = { event, branchId, tableIds, at: new Date().toISOString() };
    this.events.emit(FLOOR_DOMAIN_EVENT, payload);
  }
}
