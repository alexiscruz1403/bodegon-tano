import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type RestaurantSettings, Role, restaurantUpdateSchema } from '@gastro/shared';
import { createZodDto } from 'nestjs-zod';
import { InvalidatesCacheInterceptor } from '../../common/cache/invalidates-cache.interceptor';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../prisma/prisma.service';

class RestaurantUpdateDto extends createZodDto(restaurantUpdateSchema) {}

const select = {
  id: true,
  name: true,
  slug: true,
  logoUrl: true,
  currency: true,
  timezone: true,
  hideUnavailableProducts: true,
  autoConfirmQrOrders: true,
} as const;

/** Configuración del restaurante. En la etapa 1 solo se editan los ajustes de la carta. */
@Injectable()
export class RestaurantService {
  constructor(private readonly prisma: PrismaService) {}

  async get(id: string): Promise<RestaurantSettings> {
    const found = await this.prisma.restaurant.findUnique({ where: { id }, select });
    if (!found) throw new NotFoundException('Restaurante inexistente.');
    return found;
  }

  async update(id: string, dto: RestaurantUpdateDto): Promise<RestaurantSettings> {
    await this.get(id);
    return this.prisma.restaurant.update({ where: { id }, data: dto, select });
  }
}

@ApiTags('restaurant')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@UseInterceptors(InvalidatesCacheInterceptor)
@Controller('restaurant')
export class RestaurantController {
  constructor(private readonly restaurant: RestaurantService) {}

  @Get()
  get(@CurrentUser() user: RequestUser): Promise<RestaurantSettings> {
    return this.restaurant.get(user.restaurantId);
  }

  @Patch()
  update(
    @CurrentUser() user: RequestUser,
    @Body() dto: RestaurantUpdateDto,
  ): Promise<RestaurantSettings> {
    return this.restaurant.update(user.restaurantId, dto);
  }
}

@Module({ controllers: [RestaurantController], providers: [RestaurantService] })
export class RestaurantModule {}
