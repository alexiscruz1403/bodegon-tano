import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PickupBoardService } from './pickup-board.service';
import { PublicOrdersController } from './public-orders.controller';
import { PublicPickupController } from './public-pickup.controller';

@Module({
  controllers: [PublicOrdersController, PublicPickupController, OrdersController],
  providers: [OrdersService, PickupBoardService],
  exports: [OrdersService, PickupBoardService],
})
export class OrdersModule {}
