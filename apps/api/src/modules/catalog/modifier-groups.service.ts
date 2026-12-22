import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type ModifierGroup, Role } from '@gastro/shared';
import { CacheService } from '../../common/cache/cache.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { money } from '../../common/money';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  type ModifierGroupDto,
  type ModifierGroupUpdateDto,
  type ModifierOptionDto,
  type ModifierOptionUpdateDto,
} from './dto/catalog.dto';

const groupInclude = {
  options: { orderBy: { sortOrder: 'asc' } },
  products: {
    where: { product: { isActive: true } },
    include: { product: { select: { id: true, name: true } } },
  },
} satisfies Prisma.ModifierGroupInclude;

type GroupRow = Prisma.ModifierGroupGetPayload<{ include: typeof groupInclude }>;

function toGroup(g: GroupRow): ModifierGroup {
  return {
    id: g.id,
    name: g.name,
    minSelect: g.minSelect,
    maxSelect: g.maxSelect,
    options: g.options.map((o) => ({
      id: o.id,
      name: o.name,
      priceDelta: money(o.priceDelta),
      isAvailable: o.isAvailable,
      sortOrder: o.sortOrder,
    })),
    products: g.products.map((p) => p.product),
  };
}

const OPTION_IN_USE =
  'Una de las opciones tiene pedidos en el historial: marcala como no disponible en vez de borrarla.';

@Injectable()
export class ModifierGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  list(restaurantId: string): Promise<ModifierGroup[]> {
    return this.cache.wrap(restaurantId, 'modifier-groups', () => this.load(restaurantId));
  }

  private async load(restaurantId: string): Promise<ModifierGroup[]> {
    const rows = await this.prisma.modifierGroup.findMany({
      where: { restaurantId },
      orderBy: { name: 'asc' },
      include: groupInclude,
    });
    return rows.map(toGroup);
  }

  async get(restaurantId: string, id: string): Promise<ModifierGroup> {
    const found = await this.prisma.modifierGroup.findFirst({
      where: { id, restaurantId },
      include: groupInclude,
    });
    if (!found) throw new NotFoundException('Grupo de adicionales inexistente.');
    return toGroup(found);
  }

  async create(restaurantId: string, dto: ModifierGroupDto): Promise<ModifierGroup> {
    const { options, ...data } = dto;
    const created = await this.prisma.modifierGroup.create({
      data: {
        ...data,
        restaurantId,
        options: { create: options.map(({ id: _id, ...o }, sortOrder) => ({ ...o, sortOrder })) },
      },
    });
    return this.get(restaurantId, created.id);
  }

  /** Si vienen opciones, reemplazan a las actuales (por id: se actualizan, crean o borran). */
  async update(
    restaurantId: string,
    id: string,
    dto: ModifierGroupUpdateDto,
  ): Promise<ModifierGroup> {
    const current = await this.get(restaurantId, id);
    const { options, ...data } = dto;
    const min = data.minSelect ?? current.minSelect;
    const max = data.maxSelect ?? current.maxSelect;
    const optionCount = options?.length ?? current.options.length;
    if (max < min) throw new BadRequestException('El máximo no puede ser menor que el mínimo.');
    if (min > optionCount) throw new BadRequestException('Hay menos opciones que el mínimo.');

    await this.prisma.$transaction(async (tx) => {
      await tx.modifierGroup.update({ where: { id }, data });
      if (!options) return;
      const currentIds = new Set(current.options.map((o) => o.id));
      const keptIds = new Set(options.flatMap((o) => (o.id && currentIds.has(o.id) ? [o.id] : [])));
      const removed = [...currentIds].filter((oid) => !keptIds.has(oid));
      if (removed.length > 0) {
        const used = await tx.orderItemModifier.count({
          where: { modifierOptionId: { in: removed } },
        });
        if (used > 0) throw new ConflictException(OPTION_IN_USE);
        await tx.modifierOption.deleteMany({ where: { id: { in: removed } } });
      }
      const seen = new Set<string>();
      for (const [sortOrder, { id: optionId, ...o }] of options.entries()) {
        if (optionId && keptIds.has(optionId) && !seen.has(optionId)) {
          seen.add(optionId);
          await tx.modifierOption.update({ where: { id: optionId }, data: { ...o, sortOrder } });
        } else {
          await tx.modifierOption.create({ data: { ...o, sortOrder, groupId: id } });
        }
      }
    });
    return this.get(restaurantId, id);
  }

  async remove(restaurantId: string, id: string): Promise<void> {
    await this.get(restaurantId, id);
    const used = await this.prisma.orderItemModifier.count({
      where: { modifierOption: { groupId: id } },
    });
    if (used > 0) throw new ConflictException(OPTION_IN_USE);
    await this.prisma.modifierGroup.delete({ where: { id } });
  }

  async addOption(
    restaurantId: string,
    groupId: string,
    dto: ModifierOptionDto,
  ): Promise<ModifierGroup> {
    const group = await this.get(restaurantId, groupId);
    const { id: _id, ...data } = dto;
    await this.prisma.modifierOption.create({
      data: { ...data, groupId, sortOrder: group.options.length },
    });
    return this.get(restaurantId, groupId);
  }

  /** Caja y cocina solo pueden cambiar la disponibilidad; el resto es del administrador. */
  async updateOption(
    user: RequestUser,
    optionId: string,
    dto: ModifierOptionUpdateDto,
  ): Promise<ModifierGroup> {
    if (user.role !== Role.ADMIN) {
      const fields = Object.keys(dto).filter((k) => dto[k as keyof typeof dto] !== undefined);
      if (fields.some((f) => f !== 'isAvailable')) {
        throw new ForbiddenException('Solo podés cambiar la disponibilidad.');
      }
    }
    const option = await this.findOption(user.restaurantId, optionId);
    await this.prisma.modifierOption.update({ where: { id: optionId }, data: dto });
    return this.get(user.restaurantId, option.groupId);
  }

  async removeOption(restaurantId: string, optionId: string): Promise<ModifierGroup> {
    const option = await this.findOption(restaurantId, optionId);
    const group = await this.get(restaurantId, option.groupId);
    if (group.options.length <= Math.max(1, group.minSelect)) {
      throw new BadRequestException('El grupo se quedaría con menos opciones que el mínimo.');
    }
    const used = await this.prisma.orderItemModifier.count({
      where: { modifierOptionId: optionId },
    });
    if (used > 0) throw new ConflictException(OPTION_IN_USE);
    await this.prisma.modifierOption.delete({ where: { id: optionId } });
    return this.get(restaurantId, option.groupId);
  }

  private async findOption(restaurantId: string, id: string) {
    const found = await this.prisma.modifierOption.findFirst({
      where: { id, group: { restaurantId } },
    });
    if (!found) throw new NotFoundException('Opción inexistente.');
    return found;
  }
}
