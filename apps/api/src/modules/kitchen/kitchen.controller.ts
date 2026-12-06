import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type KitchenOrder, type OrderDetail, Role } from '@gastro/shared';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { KitchenStatusDto } from '../orders/dto/orders.dto';
import { OrdersService } from '../orders/orders.service';
import { KitchenService } from './kitchen.service';

/** Pantalla de cocina (SPEC §9.8). */
@ApiTags('kitchen')
@ApiBearerAuth()
@Roles(Role.ADMIN, Role.COOK)
@Controller()
export class KitchenController {
  constructor(
    private readonly kitchen: KitchenService,
    private readonly orders: OrdersService,
  ) {}

  @Get('branches/:branchId/kitchen/orders')
  list(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ): Promise<KitchenOrder[]> {
    return this.kitchen.orders(user, branchId);
  }

  /** Atajo: empezar (PREPARING) o terminar (READY). Valida máquina de estados y policy. */
  @Patch('kitchen/orders/:id/status')
  changeStatus(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: KitchenStatusDto,
  ): Promise<OrderDetail> {
    return this.orders.changeStatus(user, id, dto.status, null);
  }
}
