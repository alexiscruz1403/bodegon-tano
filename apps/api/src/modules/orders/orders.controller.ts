import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type OrderDetail, type OrderSummary, type Paginated, Role } from '@gastro/shared';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CancelOrderDto,
  OrderItemsDto,
  OrderListQueryDto,
  OrderStatusDto,
  PaymentDto,
  PickupDto,
  StaffOrderDto,
} from './dto/orders.dto';
import { OrdersService } from './orders.service';

/** Pedidos del personal. Las reglas finas por rol y estado viven en las policies de shared. */
@ApiTags('orders')
@ApiBearerAuth()
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('branches/:branchId/orders')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  create(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: StaffOrderDto,
  ): Promise<OrderDetail> {
    return this.orders.createStaff(user, branchId, dto);
  }

  @Get('branches/:branchId/orders')
  list(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Query() query: OrderListQueryDto,
  ): Promise<Paginated<OrderSummary>> {
    return this.orders.list(user, branchId, query);
  }

  /** Vista previa antes de entregar: busca el pedido de hoy por número + código. */
  @Get('branches/:branchId/orders/pickup')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  findPickup(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Query() query: PickupDto,
  ): Promise<OrderDetail> {
    return this.orders.findPickup(user, branchId, query);
  }

  @Post('branches/:branchId/orders/pickup')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  @HttpCode(HttpStatus.OK)
  deliverPickup(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: PickupDto,
  ): Promise<OrderDetail> {
    return this.orders.deliverPickup(user, branchId, dto);
  }

  @Get('orders/:id')
  get(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrderDetail> {
    return this.orders.detail(user, id);
  }

  @Patch('orders/:id/status')
  changeStatus(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderStatusDto,
  ): Promise<OrderDetail> {
    return this.orders.changeStatus(user, id, dto.status, dto.note ?? null, dto.agoSeconds);
  }

  @Post('orders/:id/cancel')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
  ): Promise<OrderDetail> {
    return this.orders.cancel(user, id, dto.reason);
  }

  @Patch('orders/:id/items')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  updateItems(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderItemsDto,
  ): Promise<OrderDetail> {
    return this.orders.updateItems(user, id, dto.items);
  }

  @Post('orders/:id/payment')
  @Roles(Role.ADMIN, Role.CASHIER)
  @HttpCode(HttpStatus.OK)
  pay(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaymentDto,
  ): Promise<OrderDetail> {
    return this.orders.registerPayment(user, id, dto.method, dto.agoSeconds);
  }
}
