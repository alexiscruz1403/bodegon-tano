import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type BranchView,
  type ClosureView,
  type OpeningHourView,
  Role,
  branchInputSchema,
  branchUpdateSchema,
  closureInputSchema,
  openingHoursSchema,
} from '@gastro/shared';
import { createZodDto } from 'nestjs-zod';
import { InvalidatesCacheInterceptor } from '../../common/cache/invalidates-cache.interceptor';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { BranchesService } from './branches.service';

class BranchDto extends createZodDto(branchInputSchema) {}
class BranchUpdateDto extends createZodDto(branchUpdateSchema) {}
class OpeningHoursDto extends createZodDto(openingHoursSchema) {}
class ClosureDto extends createZodDto(closureInputSchema) {}

/** Sucursales, horarios y cierres (SPEC §9.2). */
@ApiTags('branches')
@ApiBearerAuth()
@UseInterceptors(InvalidatesCacheInterceptor)
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  list(@CurrentUser() user: RequestUser): Promise<BranchView[]> {
    return this.branches.list(user);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@CurrentUser() user: RequestUser, @Body() dto: BranchDto): Promise<BranchView> {
    return this.branches.create(user, dto);
  }

  @Get(':branchId')
  get(@Param('branchId', ParseUUIDPipe) branchId: string): Promise<BranchView> {
    return this.branches.get(branchId);
  }

  @Patch(':branchId')
  @Roles(Role.ADMIN)
  update(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: BranchUpdateDto,
  ): Promise<BranchView> {
    return this.branches.update(branchId, dto);
  }

  @Get(':branchId/opening-hours')
  hours(@Param('branchId', ParseUUIDPipe) branchId: string): Promise<OpeningHourView[]> {
    return this.branches.hours(branchId);
  }

  @Put(':branchId/opening-hours')
  @Roles(Role.ADMIN)
  replaceHours(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: OpeningHoursDto,
  ): Promise<OpeningHourView[]> {
    return this.branches.replaceHours(branchId, dto);
  }

  @Get(':branchId/closures')
  @Roles(Role.ADMIN)
  closures(@Param('branchId', ParseUUIDPipe) branchId: string): Promise<ClosureView[]> {
    return this.branches.closures(branchId);
  }

  @Post(':branchId/closures')
  @Roles(Role.ADMIN)
  addClosure(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: ClosureDto,
  ): Promise<ClosureView> {
    return this.branches.addClosure(branchId, dto);
  }

  @Delete(':branchId/closures/:id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeClosure(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.branches.removeClosure(branchId, id);
  }
}
