import { Module } from '@nestjs/common';
import { BranchAccessService } from '../../common/branch-access.service';
import { OrdersModule } from '../orders/orders.module';
import { KitchenController } from './kitchen.controller';
import { KitchenService } from './kitchen.service';

@Module({
  imports: [OrdersModule],
  controllers: [KitchenController],
  providers: [KitchenService, BranchAccessService],
})
export class KitchenModule {}
