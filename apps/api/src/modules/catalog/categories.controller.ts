import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Category, Role } from '@gastro/shared';
import { InvalidatesCacheInterceptor } from '../../common/cache/invalidates-cache.interceptor';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CategoriesService } from './categories.service';
import { CategoryDto, CategoryUpdateDto, IdsDto } from './dto/catalog.dto';

@ApiTags('catalog')
@ApiBearerAuth()
@UseInterceptors(InvalidatesCacheInterceptor)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /** Todo el personal la lee (la pantalla de disponibilidad agrupa por categoría). */
  @Get()
  list(@CurrentUser() user: RequestUser): Promise<Category[]> {
    return this.categories.list(user.restaurantId);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@CurrentUser() user: RequestUser, @Body() dto: CategoryDto): Promise<Category> {
    return this.categories.create(user.restaurantId, dto);
  }

  @Put('order')
  @Roles(Role.ADMIN)
  reorder(@CurrentUser() user: RequestUser, @Body() dto: IdsDto): Promise<Category[]> {
    return this.categories.reorder(user.restaurantId, dto.ids);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CategoryUpdateDto,
  ): Promise<Category> {
    return this.categories.update(user.restaurantId, id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.categories.remove(user.restaurantId, id);
  }
}
