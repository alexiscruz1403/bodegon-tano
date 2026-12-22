import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type Product,
  type ProductQuery,
  type ProductSummary,
  type Variant,
  fromCents,
  fromPriceCents,
} from '@gastro/shared';
import { BranchAccessService } from '../../common/branch-access.service';
import { branchAvailability } from '../../common/branch-availability';
import { CacheService } from '../../common/cache/cache.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { money } from '../../common/money';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from './categories.service';
import {
  type ProductDto,
  type ProductUpdateDto,
  type VariantDto,
  type VariantUpdateDto,
} from './dto/catalog.dto';
import { planVariantSync } from './variant-sync';

const productInclude = {
  variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
  modifierGroups: {
    orderBy: { sortOrder: 'asc' },
    include: { group: { select: { id: true, name: true } } },
  },
} satisfies Prisma.ProductInclude;

type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;
type Tx = Prisma.TransactionClient;

function toVariant(v: ProductRow['variants'][number]): Variant {
  return {
    id: v.id,
    name: v.name,
    price: money(v.price),
    isDefault: v.isDefault,
    sortOrder: v.sortOrder,
  };
}

function toSummary(p: ProductRow): ProductSummary {
  const variants = p.variants.map(toVariant);
  return {
    id: p.id,
    categoryId: p.categoryId,
    name: p.name,
    description: p.description,
    basePrice: money(p.basePrice),
    imageUrl: p.imageUrl,
    prepTimeMinutes: p.prepTimeMinutes,
    sortOrder: p.sortOrder,
    isAvailable: p.isAvailable,
    variantCount: variants.length,
    fromPrice: fromCents(fromPriceCents({ basePrice: money(p.basePrice), variants })),
    modifierGroups: p.modifierGroups.map((m) => m.group),
  };
}

function toProduct(p: ProductRow): Product {
  return {
    id: p.id,
    categoryId: p.categoryId,
    name: p.name,
    description: p.description,
    basePrice: money(p.basePrice),
    imageUrl: p.imageUrl,
    prepTimeMinutes: p.prepTimeMinutes,
    sortOrder: p.sortOrder,
    isAvailable: p.isAvailable,
    variants: p.variants.map(toVariant),
    modifierGroupIds: p.modifierGroups.map((m) => m.groupId),
  };
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly branchAccess: BranchAccessService,
    private readonly cache: CacheService,
  ) {}

  /** Con `branchId`, `isAvailable` es la disponibilidad efectiva en esa sucursal. */
  async list(user: RequestUser, query: ProductQuery): Promise<ProductSummary[]> {
    if (query.branchId) await this.branchAccess.assert(user, query.branchId);
    // Las búsquedas por texto no se guardan: serían claves casi siempre de un solo uso.
    if (query.q) return this.load(user, query);
    const key = `products:${query.branchId ?? ''}:${query.categoryId ?? ''}:${query.available ?? ''}`;
    return this.cache.wrap(user.restaurantId, key, () => this.load(user, query));
  }

  private async load(user: RequestUser, query: ProductQuery): Promise<ProductSummary[]> {
    const available = query.branchId
      ? await branchAvailability(this.prisma, query.branchId)
      : (_id: string, global: boolean) => global;
    const rows = await this.prisma.product.findMany({
      where: {
        restaurantId: user.restaurantId,
        isActive: true,
        categoryId: query.categoryId,
        name: query.q ? { contains: query.q, mode: 'insensitive' } : undefined,
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
      include: productInclude,
    });
    return rows
      .map((p) => ({ ...toSummary(p), isAvailable: available(p.id, p.isAvailable) }))
      .filter(
        (p) => query.available === undefined || p.isAvailable === (query.available === 'true'),
      );
  }

  async get(restaurantId: string, id: string): Promise<Product> {
    return toProduct(await this.find(this.prisma, restaurantId, id));
  }

  async create(restaurantId: string, dto: ProductDto): Promise<Product> {
    await this.categories.assertOwned(restaurantId, dto.categoryId);
    await this.assertGroupsOwned(restaurantId, dto.modifierGroupIds);
    const last = await this.prisma.product.aggregate({
      where: { categoryId: dto.categoryId },
      _max: { sortOrder: true },
    });
    const { variants, modifierGroupIds, ...data } = dto;
    const created = await this.prisma.product.create({
      data: {
        ...data,
        restaurantId,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        variants: {
          create: variants.map(({ id: _id, ...v }, sortOrder) => ({ ...v, sortOrder })),
        },
        modifierGroups: {
          create: modifierGroupIds.map((groupId, sortOrder) => ({ groupId, sortOrder })),
        },
      },
    });
    return this.get(restaurantId, created.id);
  }

  async update(restaurantId: string, id: string, dto: ProductUpdateDto): Promise<Product> {
    const current = await this.find(this.prisma, restaurantId, id);
    if (dto.categoryId) await this.categories.assertOwned(restaurantId, dto.categoryId);
    if (dto.modifierGroupIds) await this.assertGroupsOwned(restaurantId, dto.modifierGroupIds);
    const { variants, modifierGroupIds, ...data } = dto;

    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data });
      // Cambiar la disponibilidad general la aplica a todas las sucursales.
      if (dto.isAvailable !== undefined && dto.isAvailable !== current.isAvailable) {
        await tx.branchProductAvailability.deleteMany({ where: { productId: id } });
      }
      if (variants) {
        const existing = await tx.productVariant.findMany({
          where: { productId: id, isActive: true },
          select: { id: true },
        });
        const plan = planVariantSync(
          existing.map((v) => v.id),
          variants,
        );
        if (plan.deactivate.length > 0) {
          await tx.productVariant.updateMany({
            where: { id: { in: plan.deactivate } },
            data: { isActive: false, isDefault: false },
          });
        }
        for (const { id: variantId, ...v } of plan.update) {
          await tx.productVariant.update({ where: { id: variantId }, data: v });
        }
        if (plan.create.length > 0) {
          await tx.productVariant.createMany({
            data: plan.create.map((v) => ({ ...v, productId: id })),
          });
        }
      }
      if (modifierGroupIds) {
        await tx.productModifierGroup.deleteMany({ where: { productId: id } });
        await tx.productModifierGroup.createMany({
          data: modifierGroupIds.map((groupId, sortOrder) => ({
            productId: id,
            groupId,
            sortOrder,
          })),
        });
      }
    });
    return this.get(restaurantId, id);
  }

  /** Borrado lógico: los pedidos viejos lo siguen mostrando con su nombre y precio. */
  async remove(restaurantId: string, id: string): Promise<void> {
    await this.find(this.prisma, restaurantId, id);
    await this.prisma.product.update({ where: { id }, data: { isActive: false } });
  }

  /** Sin `branchId` cambia la disponibilidad global; con `branchId`, solo la de esa sucursal. */
  async setAvailability(
    user: RequestUser,
    id: string,
    isAvailable: boolean,
    branchId?: string,
  ): Promise<Product> {
    await this.find(this.prisma, user.restaurantId, id);
    if (!branchId) {
      // Sin sucursal es el valor general: vale para todas y descarta lo marcado en cada una.
      await this.prisma.$transaction([
        this.prisma.product.update({ where: { id }, data: { isAvailable } }),
        this.prisma.branchProductAvailability.deleteMany({ where: { productId: id } }),
      ]);
      return this.get(user.restaurantId, id);
    }
    await this.branchAccess.assert(user, branchId);
    await this.prisma.branchProductAvailability.upsert({
      where: { branchId_productId: { branchId, productId: id } },
      create: { branchId, productId: id, isAvailable },
      update: { isAvailable },
    });
    return { ...(await this.get(user.restaurantId, id)), isAvailable };
  }

  // ── Variantes sueltas ──────────────────────────────────────────────────

  async addVariant(restaurantId: string, productId: string, dto: VariantDto): Promise<Product> {
    const product = await this.find(this.prisma, restaurantId, productId);
    const isFirst = product.variants.length === 0;
    await this.prisma.$transaction(async (tx) => {
      const makeDefault = isFirst || dto.isDefault;
      if (makeDefault) await this.clearDefault(tx, productId);
      await tx.productVariant.create({
        data: {
          productId,
          name: dto.name,
          price: dto.price,
          isDefault: makeDefault,
          sortOrder: product.variants.length,
        },
      });
    });
    return this.get(restaurantId, productId);
  }

  async updateVariant(
    restaurantId: string,
    variantId: string,
    dto: VariantUpdateDto,
  ): Promise<Product> {
    const variant = await this.findVariant(restaurantId, variantId);
    if (dto.isDefault === false && variant.isDefault) {
      throw new BadRequestException('Elegí otra variante por defecto antes de quitar esta.');
    }
    await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await this.clearDefault(tx, variant.productId);
      await tx.productVariant.update({ where: { id: variantId }, data: dto });
    });
    return this.get(restaurantId, variant.productId);
  }

  async removeVariant(restaurantId: string, variantId: string): Promise<Product> {
    const variant = await this.findVariant(restaurantId, variantId);
    await this.prisma.$transaction(async (tx) => {
      await tx.productVariant.update({
        where: { id: variantId },
        data: { isActive: false, isDefault: false },
      });
      if (variant.isDefault) {
        const next = await tx.productVariant.findFirst({
          where: { productId: variant.productId, isActive: true },
          orderBy: { sortOrder: 'asc' },
        });
        if (next)
          await tx.productVariant.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
    return this.get(restaurantId, variant.productId);
  }

  // ── Ayudas ─────────────────────────────────────────────────────────────

  private async find(db: Tx, restaurantId: string, id: string): Promise<ProductRow> {
    const found = await db.product.findFirst({
      where: { id, restaurantId, isActive: true },
      include: productInclude,
    });
    if (!found) throw new NotFoundException('Producto inexistente.');
    return found;
  }

  private async findVariant(restaurantId: string, id: string) {
    const found = await this.prisma.productVariant.findFirst({
      where: { id, isActive: true, product: { restaurantId, isActive: true } },
    });
    if (!found) throw new NotFoundException('Variante inexistente.');
    return found;
  }

  private async clearDefault(tx: Tx, productId: string): Promise<void> {
    await tx.productVariant.updateMany({ where: { productId }, data: { isDefault: false } });
  }

  private async assertGroupsOwned(restaurantId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const unique = new Set(ids);
    if (unique.size !== ids.length) throw new BadRequestException('Hay grupos repetidos.');
    const count = await this.prisma.modifierGroup.count({
      where: { restaurantId, id: { in: ids } },
    });
    if (count !== unique.size) throw new NotFoundException('Grupo de adicionales inexistente.');
  }
}
