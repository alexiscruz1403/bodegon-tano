import { Global, Module } from '@nestjs/common';
import { BranchAccessService } from './branch-access.service';
import { BranchScheduleService } from './branch-schedule.service';
import { CacheService } from './cache/cache.service';

/** Servicios transversales disponibles en todos los módulos. */
@Global()
@Module({
  providers: [BranchAccessService, BranchScheduleService, CacheService],
  exports: [BranchAccessService, BranchScheduleService, CacheService],
})
export class CommonModule {}
