import { Module } from '@nestjs/common';
import { FloorController } from './floor.controller';
import { FloorService } from './floor.service';
import { TableSessionsController } from './table-sessions.controller';
import { TableSessionsService } from './table-sessions.service';

@Module({
  controllers: [FloorController, TableSessionsController],
  providers: [FloorService, TableSessionsService],
  exports: [TableSessionsService],
})
export class FloorModule {}
