import { Module } from '@nestjs/common';
import { BranchAccessService } from '../../common/branch-access.service';
import { FloorController } from './floor.controller';
import { FloorService } from './floor.service';
import { TableSessionsController } from './table-sessions.controller';
import { TableSessionsService } from './table-sessions.service';

@Module({
  controllers: [FloorController, TableSessionsController],
  providers: [FloorService, TableSessionsService, BranchAccessService],
})
export class FloorModule {}
