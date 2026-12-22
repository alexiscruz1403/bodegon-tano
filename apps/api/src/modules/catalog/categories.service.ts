import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type Category } from '@gastro/shared';
import { CacheService } from '../../common/cache/cache.service';
import { PrismaService } from '../../prisma/prisma.service';
import { type CategoryDto, type CategoryUpdateDto } from './dto/catalog.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  list(restaurantId: string): Promise<Category[]> {
    return this.cache.wrap(restaurantId, 'categories', () => this.load(restaurantId));
  }

  /** Sin caché: las escrituras responden con lo que acaban de guardar. */
  private async load(restaurantId: string): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({
      where: { restaurantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { isActive: true } } } } },
    });
    return rows.map(({ _count, restaurantId: _r, ...c }) => ({
      ...c,
      productCount: _count.products,
    }));
  }

  async create(restaurantId: string, dto: CategoryDto): Promise<Category> {
    const last = await this.prisma.category.aggregate({
      where: { restaurantId },
      _max: { sortOrder: true },
    });
    const created = await this.prisma.category.create({
      data: { ...dto, restaurantId, sortOrder: (last._max.sortOrder ?? -1) + 1 },
    });
    return this.get(restaurantId, created.id);
  }

  async update(restaurantId: string, id: string, dto: CategoryUpdateDto): Promise<Category> {
    await this.assertOwned(restaurantId, id);
    await this.prisma.category.update({ where: { id }, data: dto });
    return this.get(restaurantId, id);
  }

  /**
   * Una categoría con productos no se borra: se ofrece ocultarla. Los productos ya eliminados
   * (inactivos) se limpian si no tienen pedidos; si alguno tiene historial, la categoría queda.
   */
  async remove(restaurantId: string, id: string): Promise<void> {
    await this.assertOwned(restaurantId, id);
    const active = await this.prisma.product.count({ where: { categoryId: id, isActive: true } });
    if (active > 0) {
      throw new ConflictException(
        `Tiene ${active} producto${active === 1 ? '' : 's'}. Movelos a otra categoría o ocultala.`,
      );
    }
    const withHistory = await this.prisma.product.count({
      where: { categoryId: id, orderItems: { some: {} } },
    });
    if (withHistory > 0) {
      throw new ConflictException('Tiene productos con pedidos en el historial. Ocultala.');
    }
    await this.prisma.$transaction([
      this.prisma.product.deleteMany({ where: { categoryId: id } }),
      this.prisma.category.delete({ where: { id } }),
    ]);
  }

  async reorder(restaurantId: string, ids: string[]): Promise<Category[]> {
    const owned = await this.prisma.category.count({ where: { restaurantId, id: { in: ids } } });
    if (owned !== new Set(ids).size) throw new NotFoundException('Categoría inexistente.');
    await this.prisma.$transaction(
      ids.map((id, sortOrder) =>
        this.prisma.category.update({ where: { id }, data: { sortOrder } }),
      ),
    );
    return this.load(restaurantId);
  }

  private async get(restaurantId: string, id: string): Promise<Category> {
    const found = (await this.load(restaurantId)).find((c) => c.id === id);
    if (!found) throw new NotFoundException('Categoría inexistente.');
    return found;
  }

  async assertOwned(restaurantId: string, id: string): Promise<void> {
    const found = await this.prisma.category.findFirst({
      where: { id, restaurantId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Categoría inexistente.');
  }
}
