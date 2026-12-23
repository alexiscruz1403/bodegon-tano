import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeService } from './realtime.service';

@Module({
  imports: [OrdersModule],
  providers: [RealtimeGateway, RealtimeService],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
