import { Controller, Get, Header, Module, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type PublicMenu, type QrResolution, Role } from '@gastro/shared';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { MenuService } from './menu.service';

@ApiTags('public')
@Public()
@Controller('public')
export class MenuController {
  constructor(private readonly menu: MenuService) {}

  @Get('restaurants/:restaurantSlug/branches/:branchSlug/menu')
  @Header('Cache-Control', 'public, max-age=10')
  get(
    @Param('restaurantSlug') restaurantSlug: string,
    @Param('branchSlug') branchSlug: string,
  ): Promise<PublicMenu> {
    return this.menu.menu(restaurantSlug, branchSlug);
  }

  @Get('qr/:qrToken')
  resolveQr(@Param('qrToken') qrToken: string): Promise<QrResolution> {
    return this.menu.resolveQr(qrToken);
  }
}

@ApiTags('orders')
@ApiBearerAuth()
@Controller()
export class StaffMenuController {
  constructor(private readonly menu: MenuService) {}

  @Get('branches/:branchId/menu')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  get(@Param('branchId', ParseUUIDPipe) branchId: string): Promise<PublicMenu> {
    return this.menu.staffMenu(branchId);
  }
}

@Module({
  controllers: [MenuController, StaffMenuController],
  providers: [MenuService],
})
export class MenuModule {}
