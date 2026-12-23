import { Module } from '@nestjs/common';
import { FloorModule } from '../floor/floor.module';
import { OrdersModule } from '../orders/orders.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { DemoPresenceService } from './demo-presence.service';
import { DemoResetService } from './demo-reset.service';
import { DemoRunnerService } from './demo-runner.service';
import { DemoSimulatorService } from './demo-simulator.service';

/** Demo pública viva: actividad simulada y reinicio diario. No hace nada sin `DEMO_MODE=true`. */
@Module({
  imports: [OrdersModule, FloorModule, RealtimeModule],
  providers: [DemoPresenceService, DemoResetService, DemoSimulatorService, DemoRunnerService],
})
export class DemoModule {}
