import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role, type TableSessionDetail } from '@gastro/shared';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CloseSessionDto, OpenSessionDto, TransferDto } from './dto/floor.dto';
import { TableSessionsService } from './table-sessions.service';

/** Abrir, ver, cerrar y transferir mesas. La nota 1 (mozo solo en sus mesas) se valida en el service. */
@ApiTags('floor')
@ApiBearerAuth()
@Controller('tables/:tableId')
export class TableSessionsController {
  constructor(private readonly sessions: TableSessionsService) {}

  @Post('sessions')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  open(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: OpenSessionDto,
  ): Promise<TableSessionDetail> {
    return this.sessions.open(user, tableId, dto);
  }

  @Get('sessions/current')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  current(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
  ): Promise<TableSessionDetail> {
    return this.sessions.current(user, tableId);
  }

  @Post('sessions/current/close')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  @HttpCode(HttpStatus.NO_CONTENT)
  close(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: CloseSessionDto,
  ): Promise<void> {
    return this.sessions.close(user, tableId, dto.paymentMethod);
  }

  @Post('transfer')
  @Roles(Role.ADMIN, Role.WAITER, Role.CASHIER)
  @HttpCode(HttpStatus.OK)
  transfer(
    @CurrentUser() user: RequestUser,
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: TransferDto,
  ): Promise<TableSessionDetail> {
    return this.sessions.transfer(user, tableId, dto);
  }
}
