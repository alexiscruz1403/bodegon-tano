import { Module } from '@nestjs/common';
import { BranchAccessService } from '../../common/branch-access.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PickupBoardService } from './pickup-board.service';
import { PublicOrdersController } from './public-orders.controller';
import { PublicPickupController } from './public-pickup.controller';

@Module({
  controllers: [PublicOrdersController, PublicPickupController, OrdersController],
  providers: [OrdersService, PickupBoardService, BranchAccessService],
  exports: [OrdersService, PickupBoardService],
})
export class OrdersModule {}
