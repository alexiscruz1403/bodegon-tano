import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type CreatedUser,
  type PasswordResetResult,
  Role,
  type UserView,
  userCreateSchema,
  userListQuerySchema,
  userUpdateSchema,
} from '@gastro/shared';
import { createZodDto } from 'nestjs-zod';
import { CurrentUser, type RequestUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UsersService } from './users.service';

class UserCreateDto extends createZodDto(userCreateSchema) {}
class UserUpdateDto extends createZodDto(userUpdateSchema) {}
class UserListQueryDto extends createZodDto(userListQuerySchema) {}

/** Usuarios del personal (SPEC §9.3). */
@ApiTags('users')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentUser() user: RequestUser, @Query() query: UserListQueryDto): Promise<UserView[]> {
    return this.users.list(user, query);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: UserCreateDto): Promise<CreatedUser> {
    return this.users.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<UserView> {
    return this.users.get(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserUpdateDto,
  ): Promise<UserView> {
    return this.users.update(user, id, dto);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PasswordResetResult> {
    return this.users.resetPassword(user, id);
  }
}
