import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type DashboardSummary, Role, dashboardQuerySchema } from '@gastro/shared';
import { createZodDto } from 'nestjs-zod';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DashboardService } from './dashboard.service';

class DashboardQueryDto extends createZodDto(dashboardQuerySchema) {}

/** Mini dashboard del admin (etapa 6). */
@ApiTags('dashboard')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller()
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('branches/:branchId/dashboard')
  summary(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Query() query: DashboardQueryDto,
  ): Promise<DashboardSummary> {
    return this.dashboard.summary(user.restaurantId, branchId, query);
  }
}
