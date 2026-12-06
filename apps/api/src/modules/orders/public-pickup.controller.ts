import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type PickupBoard, type PickupBoardScreen } from '@gastro/shared';
import { Public } from '../../common/decorators/public.decorator';
import { PickupBoardService } from './pickup-board.service';

/** Pantalla de retiro (TV del local). Pública y sin datos personales (SPEC §9.9, RNF-06). */
@ApiTags('public')
@Public()
@Controller('public')
export class PublicPickupController {
  constructor(private readonly board: PickupBoardService) {}

  @Get('restaurants/:restaurantSlug/branches/:branchSlug/pickup-board')
  bySlugs(
    @Param('restaurantSlug') restaurantSlug: string,
    @Param('branchSlug') branchSlug: string,
  ): Promise<PickupBoardScreen> {
    return this.board.bySlugs(restaurantSlug, branchSlug);
  }

  @Get('branches/:branchId/pickup-board')
  byBranch(@Param('branchId', ParseUUIDPipe) branchId: string): Promise<PickupBoard> {
    return this.board.byBranchId(branchId);
  }
}
