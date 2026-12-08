import { Injectable, NotFoundException } from '@nestjs/common';
import { type PublicMenu, type QrResolution } from '@gastro/shared';
import { branchAvailability } from '../../common/branch-availability';
import { BranchScheduleService } from '../../common/branch-schedule.service';
import { money } from '../../common/money';
import { type Branch, type Restaurant } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Carta pública (sin login). Solo expone lo que el cliente necesita para pedir. */
@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedule: BranchScheduleService,
  ) {}

  async menu(restaurantSlug: string, branchSlug: string): Promise<PublicMenu> {
    const branch = await this.prisma.branch.findFirst({
      where: { slug: branchSlug, isActive: true, restaurant: { slug: restaurantSlug } },
      include: { restaurant: true },
    });
    if (!branch) throw new NotFoundException('No encontramos esta carta.');
    return this.build(branch, branch.restaurant.hideUnavailableProducts);
  }

  /** La misma carta para el personal (mostrador, modificar pedidos): incluye lo no disponible. */
  async staffMenu(branchId: string): Promise<PublicMenu> {
    const branch = await this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      include: { restaurant: true },
    });
    return this.build(branch, false);
  }

  private async build(
    branch: Branch & { restaurant: Restaurant },
    hide: boolean,
  ): Promise<PublicMenu> {
    const { restaurant } = branch;

    const [categories, available, status] = await Promise.all([
      this.categories(restaurant.id, hide),
      branchAvailability(this.prisma, branch.id),
      this.schedule.status(branch.id, restaurant.timezone),
    ]);

    return {
      restaurant: {
        name: restaurant.name,
        slug: restaurant.slug,
        logoUrl: restaurant.logoUrl,
        currency: restaurant.currency,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        slug: branch.slug,
        address: branch.address,
        isOpen: status.isOpen,
        nextOpening: status.nextOpening,
        acceptsTakeaway: branch.acceptsTakeaway && branch.acceptsOnline,
      },
      categories: categories
        .map((c) => ({
          ...c,
          products: c.products
            .map((p) => ({ ...p, isAvailable: available(p.id, p.isAvailable) }))
            .filter((p) => !hide || p.isAvailable),
        }))
        .filter((c) => c.products.length > 0)
        .map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          products: c.products.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            basePrice: money(p.basePrice),
            imageUrl: p.imageUrl,
            prepTimeMinutes: p.prepTimeMinutes,
            isAvailable: p.isAvailable,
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
              options: g.options.map((o) => ({
                id: o.id,
                name: o.name,
                priceDelta: money(o.priceDelta),
                isAvailable: o.isAvailable,
              })),
            })),
          })),
        })),
    };
  }

  /** La disponibilidad del producto se resuelve por sucursal después, no en la consulta. */
  private categories(restaurantId: string, hide: boolean) {
    return this.prisma.category.findMany({
      where: { restaurantId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        products: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } },
            modifierGroups: {
              orderBy: { sortOrder: 'asc' },
              include: {
                group: {
                  include: {
                    options: {
                      where: hide ? { isAvailable: true } : {},
                      orderBy: { sortOrder: 'asc' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  async resolveQr(qrToken: string): Promise<QrResolution> {
    const table = await this.prisma.table.findFirst({
      where: { qrToken, isActive: true, branch: { isActive: true } },
      include: { branch: { include: { restaurant: { select: { slug: true } } } } },
    });
    if (!table) throw new NotFoundException('Este QR no corresponde a ninguna mesa.');
    return {
      restaurantSlug: table.branch.restaurant.slug,
      branchSlug: table.branch.slug,
      table: { id: table.id, label: table.label },
    };
  }
}
