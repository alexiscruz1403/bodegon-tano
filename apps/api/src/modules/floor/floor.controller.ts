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
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type DiningArea, type DiningTable, Role, type StaffRef } from '@gastro/shared';
import { type Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AreaDto,
  AreaUpdateDto,
  LayoutDto,
  QrFormatDto,
  TableDto,
  TableStatusDto,
  TableUpdateDto,
  TableWaiterDto,
} from './dto/floor.dto';
import { FloorService } from './floor.service';

class AreasQueryDto extends createZodDto(
  z.object({ includeInactive: z.enum(['true', 'false']).optional() }),
) {}

class QrSheetQueryDto extends createZodDto(z.object({ areaId: z.uuid().optional() })) {}

/** Salones, plano y mesas (SPEC §9.4). */
@ApiTags('floor')
@ApiBearerAuth()
@Controller()
export class FloorController {
  constructor(private readonly floor: FloorService) {}

  @Get('branches/:branchId/areas')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  areas(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Query() query: AreasQueryDto,
  ): Promise<DiningArea[]> {
    return this.floor.areas(user, branchId, query.includeInactive === 'true');
  }

  @Post('branches/:branchId/areas')
  @Roles(Role.ADMIN)
  createArea(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Body() dto: AreaDto,
  ): Promise<DiningArea> {
    return this.floor.createArea(user, branchId, dto);
  }

  @Get('branches/:branchId/waiters')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  waiters(
    @CurrentUser() user: RequestUser,
    @Param('branchId', ParseUUIDPipe) branchId: string,
  ): Promise<StaffRef[]> {
    return this.floor.waiters(user, branchId);
  }

  @Patch('areas/:areaId')
  @Roles(Role.ADMIN)
  updateArea(
    @CurrentUser() user: RequestUser,
    @Param('areaId', ParseUUIDPipe) areaId: string,
    @Body() dto: AreaUpdateDto,
  ): Promise<DiningArea> {
    return this.floor.updateArea(user, areaId, dto);
  }

  @Delete('areas/:areaId')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeArea(
    @CurrentUser() user: RequestUser,
    @Param('areaId', ParseUUIDPipe) areaId: string,
  ): Promise<void> {
    return this.floor.removeArea(user, areaId);
  }

  @Put('areas/:areaId/layout')
  @Roles(Role.ADMIN)
  saveLayout(
    @CurrentUser() user: RequestUser,
    @Param('areaId', ParseUUIDPipe) areaId: string,
    @Body() dto: LayoutDto,
  ): Promise<DiningArea> {
    return this.floor.saveLayout(user, areaId, dto);
  }

  @Post('areas/:areaId/tables')
  @Roles(Role.ADMIN)
  createTable(
    @CurrentUser() user: RequestUser,
    @Param('areaId', ParseUUIDPipe) areaId: string,
    @Body() dto: TableDto,
  ): Promise<DiningTable> {
    return this.floor.createTable(user, areaId, dto);
  }

  @Patch('tables/:tableId')
  @Roles(Role.ADMIN)
  updateTable(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: TableUpdateDto,
  ): Promise<DiningTable> {
    return this.floor.updateTable(user, tableId, dto);
  }

  @Delete('tables/:tableId')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeTable(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
  ): Promise<void> {
    return this.floor.removeTable(user, tableId);
  }

  @Patch('tables/:tableId/status')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  setStatus(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: TableStatusDto,
  ): Promise<DiningTable> {
    return this.floor.setStatus(user, tableId, dto);
  }

  @Patch('tables/:tableId/waiter')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  assignWaiter(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: TableWaiterDto,
  ): Promise<DiningTable> {
    return this.floor.assignWaiter(user, tableId, dto.waiterId);
  }

  @Post('tables/:tableId/qr/regenerate')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  regenerateQr(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
  ): Promise<DiningTable> {
    return this.floor.regenerateQr(user, tableId);
  }

  /** PDF para imprimir con los QR de todas las mesas (o de un salón con `?areaId=`). */
  @Get('branches/:branchId/tables/qr.pdf')
  @Roles(Role.ADMIN)
  async qrSheet(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Query() query: QrSheetQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, body } = await this.floor.qrSheet(branchId, query.areaId);
    res
      .type('application/pdf')
      .setHeader('Content-Disposition', `attachment; filename="${filename}"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(body);
  }

  @Get('tables/:tableId/qr')
  @Roles(Role.ADMIN)
  async qr(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Query() query: QrFormatDto,
    @Res() res: Response,
  ): Promise<void> {
    const { label, body } = await this.floor.qr(user, tableId, query.format);
    const filename = `mesa-${label.replace(/[^\w-]+/g, '_')}.${query.format}`;
    res
      .type(query.format === 'svg' ? 'image/svg+xml' : 'image/png')
      .setHeader('Content-Disposition', `inline; filename="${filename}"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(body);
  }
}
