import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserService } from './user.service.js';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('profile')
  async viewProfile(@CurrentUser('id') userId: string) {
    return {
      status: 'success',
      data: await this.userService.viewProfile(userId),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Patch('profile/edit')
  async editProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() data: UpdateUserDto,
  ) {
    return {
      status: 'success',
      message: 'Profile updated successfully',
      data: await this.userService.updateUser(user.id, user, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Post()
  async createUser(
    @CurrentUser('orgId') orgId: string,
    @Body() data: CreateUserDto,
  ) {
    return {
      status: 'success',
      message: 'User created successfully',
      data: await this.userService.createUser(orgId, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Get()
  async getAllUsers(@CurrentUser('orgId') orgId: string) {
    return {
      status: 'success',
      data: await this.userService.getAllUsers(orgId),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Get(':id')
  async getUser(
    @CurrentUser('orgId') orgId: string,
    @Param('id') id: string,
  ) {
    return {
      status: 'success',
      data: await this.userService.getUser(id, orgId),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Patch(':id/edit')
  async updateUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() data: UpdateUserDto,
  ) {
    return {
      status: 'success',
      message: 'User updated successfully',
      data: await this.userService.updateUser(id, user, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Patch(':id/role')
  async changeRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() data: ChangeRoleDto,
  ) {
    return {
      status: 'success',
      message: 'User role updated successfully',
      data: await this.userService.changeRole(id, user, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Delete(':id/delete')
  @HttpCode(200)
  async deleteUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.userService.deleteUser(id, user);
    return { status: 'success', message: 'User deleted successfully' };
  }
}
