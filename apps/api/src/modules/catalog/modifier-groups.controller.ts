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
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type ModifierGroup, Role } from '@gastro/shared';
import { InvalidatesCacheInterceptor } from '../../common/cache/invalidates-cache.interceptor';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  ModifierGroupDto,
  ModifierGroupUpdateDto,
  ModifierOptionDto,
  ModifierOptionUpdateDto,
} from './dto/catalog.dto';
import { ModifierGroupsService } from './modifier-groups.service';

@ApiTags('catalog')
@ApiBearerAuth()
@UseInterceptors(InvalidatesCacheInterceptor)
@Controller()
export class ModifierGroupsController {
  constructor(private readonly groups: ModifierGroupsService) {}

  /** Caja y cocina la leen para la pantalla de disponibilidad. */
  @Get('modifier-groups')
  @Roles(Role.ADMIN, Role.CASHIER, Role.COOK)
  list(@CurrentUser() user: RequestUser): Promise<ModifierGroup[]> {
    return this.groups.list(user.restaurantId);
  }

  @Post('modifier-groups')
  @Roles(Role.ADMIN)
  create(@CurrentUser() user: RequestUser, @Body() dto: ModifierGroupDto): Promise<ModifierGroup> {
    return this.groups.create(user.restaurantId, dto);
  }

  @Get('modifier-groups/:id')
  @Roles(Role.ADMIN)
  get(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ModifierGroup> {
    return this.groups.get(user.restaurantId, id);
  }

  @Patch('modifier-groups/:id')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierGroupUpdateDto,
  ): Promise<ModifierGroup> {
    return this.groups.update(user.restaurantId, id, dto);
  }

  @Delete('modifier-groups/:id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.groups.remove(user.restaurantId, id);
  }

  @Post('modifier-groups/:id/options')
  @Roles(Role.ADMIN)
  addOption(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierOptionDto,
  ): Promise<ModifierGroup> {
    return this.groups.addOption(user.restaurantId, id, dto);
  }

  @Patch('modifier-options/:id')
  @Roles(Role.ADMIN, Role.CASHIER, Role.COOK)
  updateOption(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierOptionUpdateDto,
  ): Promise<ModifierGroup> {
    return this.groups.updateOption(user, id, dto);
  }

  @Delete('modifier-options/:id')
  @Roles(Role.ADMIN)
  removeOption(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ModifierGroup> {
    return this.groups.removeOption(user.restaurantId, id);
  }
}
