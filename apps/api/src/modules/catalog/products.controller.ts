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
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Product, type ProductSummary, Role } from '@gastro/shared';
import { InvalidatesCacheInterceptor } from '../../common/cache/invalidates-cache.interceptor';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AvailabilityDto,
  ProductDto,
  ProductQueryDto,
  ProductUpdateDto,
  VariantDto,
  VariantUpdateDto,
} from './dto/catalog.dto';
import { ProductsService } from './products.service';

@ApiTags('catalog')
@ApiBearerAuth()
@UseInterceptors(InvalidatesCacheInterceptor)
@Controller()
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get('products')
  list(
    @CurrentUser() user: RequestUser,
    @Query() query: ProductQueryDto,
  ): Promise<ProductSummary[]> {
    return this.products.list(user, query);
  }

  @Post('products')
  @Roles(Role.ADMIN)
  create(@CurrentUser() user: RequestUser, @Body() dto: ProductDto): Promise<Product> {
    return this.products.create(user.restaurantId, dto);
  }

  @Get('products/:id')
  @Roles(Role.ADMIN)
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<Product> {
    return this.products.get(user.restaurantId, id);
  }

  @Patch('products/:id')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductUpdateDto,
  ): Promise<Product> {
    return this.products.update(user.restaurantId, id, dto);
  }

  @Delete('products/:id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.products.remove(user.restaurantId, id);
  }

  /** Disponibilidad global o por sucursal (`branchId`). Caja y cocina también la cambian. */
  @Patch('products/:id/availability')
  @Roles(Role.ADMIN, Role.CASHIER, Role.COOK)
  setAvailability(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AvailabilityDto,
  ): Promise<Product> {
    return this.products.setAvailability(user, id, dto.isAvailable, dto.branchId);
  }

  @Post('products/:id/variants')
  @Roles(Role.ADMIN)
  addVariant(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VariantDto,
  ): Promise<Product> {
    return this.products.addVariant(user.restaurantId, id, dto);
  }

  @Patch('variants/:id')
  @Roles(Role.ADMIN)
  updateVariant(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VariantUpdateDto,
  ): Promise<Product> {
    return this.products.updateVariant(user.restaurantId, id, dto);
  }

  @Delete('variants/:id')
  @Roles(Role.ADMIN)
  removeVariant(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Product> {
    return this.products.removeVariant(user.restaurantId, id);
  }
}
