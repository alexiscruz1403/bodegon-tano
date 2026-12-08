import { Global, Module } from '@nestjs/common';
import { BranchAccessService } from './branch-access.service';
import { BranchScheduleService } from './branch-schedule.service';

/** Servicios transversales disponibles en todos los módulos. */
@Global()
@Module({
  providers: [BranchAccessService, BranchScheduleService],
  exports: [BranchAccessService, BranchScheduleService],
})
export class CommonModule {}
