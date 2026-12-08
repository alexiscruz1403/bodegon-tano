import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type BranchInput,
  type BranchUpdate,
  type BranchView,
  type ClosureInput,
  type ClosureView,
  type OpeningHourView,
  type OpeningHoursInput,
  Role,
} from '@gastro/shared';
import {
  BranchScheduleService,
  fromDate,
  fromTime,
  toDate,
} from '../../common/branch-schedule.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SLUG_TAKEN = 'Ya hay otra sucursal con ese slug.';

const include = {
  restaurant: { select: { timezone: true } },
  _count: { select: { users: true, tables: { where: { isActive: true } } } },
} satisfies Prisma.BranchInclude;

type BranchRow = Prisma.BranchGetPayload<{ include: typeof include }>;

/** Sucursales, horarios y cierres (SPEC §9.2). El acceso por sucursal lo cubre `BranchAccessGuard`. */
@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedule: BranchScheduleService,
  ) {}

  /** ADMIN ve todas (también las desactivadas); el resto, las activas que tiene asignadas. */
  async list(user: RequestUser): Promise<BranchView[]> {
    const rows = await this.prisma.branch.findMany({
      where: {
        restaurantId: user.restaurantId,
        ...(user.role === Role.ADMIN
          ? {}
          : { isActive: true, users: { some: { userId: user.sub } } }),
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include,
    });
    return Promise.all(rows.map((b) => this.toView(b)));
  }

  async get(branchId: string): Promise<BranchView> {
    return this.toView(await this.find(branchId));
  }

  /** La sucursal nueva queda asignada al admin que la crea. */
  async create(user: RequestUser, input: BranchInput): Promise<BranchView> {
    try {
      const created = await this.prisma.branch.create({
        data: {
          ...input,
          restaurantId: user.restaurantId,
          users: { create: { userId: user.sub } },
        },
        include,
      });
      return this.toView(created);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(SLUG_TAKEN);
      throw error;
    }
  }

  async update(branchId: string, input: BranchUpdate): Promise<BranchView> {
    try {
      const updated = await this.prisma.branch.update({
        where: { id: branchId },
        data: input,
        include,
      });
      return this.toView(updated);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(SLUG_TAKEN);
      throw error;
    }
  }

  hours(branchId: string): Promise<OpeningHourView[]> {
    return this.schedule.hours(branchId);
  }

  /** Reemplaza todas las franjas de la semana. */
  async replaceHours(branchId: string, { hours }: OpeningHoursInput): Promise<OpeningHourView[]> {
    await this.prisma.$transaction([
      this.prisma.openingHour.deleteMany({ where: { branchId } }),
      this.prisma.openingHour.createMany({
        data: hours.map((h) => ({
          branchId,
          dayOfWeek: h.dayOfWeek,
          opensAt: fromTime(h.opensAt),
          closesAt: fromTime(h.closesAt),
        })),
      }),
    ]);
    return this.schedule.hours(branchId);
  }

  /** Cierres desde hoy en adelante (los pasados no aportan a la operación). */
  async closures(branchId: string): Promise<ClosureView[]> {
    const rows = await this.prisma.branchClosure.findMany({
      where: { branchId, date: { gte: fromDate(new Date().toISOString().slice(0, 10)) } },
      orderBy: { date: 'asc' },
    });
    return rows.map((c) => ({ id: c.id, date: toDate(c.date), reason: c.reason }));
  }

  async addClosure(branchId: string, input: ClosureInput): Promise<ClosureView> {
    try {
      const c = await this.prisma.branchClosure.create({
        data: { branchId, date: fromDate(input.date), reason: input.reason ?? null },
      });
      return { id: c.id, date: toDate(c.date), reason: c.reason };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Ya hay un cierre cargado para ese día.');
      }
      throw error;
    }
  }

  async removeClosure(branchId: string, id: string): Promise<void> {
    const { count } = await this.prisma.branchClosure.deleteMany({ where: { id, branchId } });
    if (count === 0) throw new NotFoundException('Cierre inexistente.');
  }

  private async find(branchId: string): Promise<BranchRow> {
    const found = await this.prisma.branch.findUnique({ where: { id: branchId }, include });
    if (!found) throw new NotFoundException('Sucursal inexistente.');
    return found;
  }

  private async toView(b: BranchRow): Promise<BranchView> {
    const { isOpen } = await this.schedule.status(b.id, b.restaurant.timezone);
    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      address: b.address,
      phone: b.phone,
      acceptsTakeaway: b.acceptsTakeaway,
      acceptsOnline: b.acceptsOnline,
      isActive: b.isActive,
      isOpen: b.isActive && isOpen,
      userCount: b._count.users,
      tableCount: b._count.tables,
    };
  }
}
