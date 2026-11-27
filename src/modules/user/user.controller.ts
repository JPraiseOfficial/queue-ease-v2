import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserService } from './user.service.js';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('profile')
  async viewProfile(@Req() request: AuthenticatedRequest) {
    return {
      status: 'success',
      data: await this.userService.viewProfile(request.user.id),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Patch('profile/edit')
  async editProfile(
    @Req() request: AuthenticatedRequest,
    @Body() data: UpdateUserDto,
  ) {
    return {
      status: 'success',
      message: 'Profile updated successfully',
      data: await this.userService.updateUser(
        request.user.id,
        request.user,
        data,
      ),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Post()
  async createUser(
    @Req() request: AuthenticatedRequest,
    @Body() data: CreateUserDto,
  ) {
    return {
      status: 'success',
      message: 'User created successfully',
      data: await this.userService.createUser(request.user.orgId, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Get()
  async getAllUsers(@Req() request: AuthenticatedRequest) {
    return {
      status: 'success',
      data: await this.userService.getAllUsers(request.user.orgId),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Get(':id')
  async getUser(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return {
      status: 'success',
      data: await this.userService.getUser(id, request.user.orgId),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Patch(':id/edit')
  async updateUser(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: UpdateUserDto,
  ) {
    return {
      status: 'success',
      message: 'User updated successfully',
      data: await this.userService.updateUser(id, request.user, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Patch(':id/role')
  async changeRole(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: ChangeRoleDto,
  ) {
    return {
      status: 'success',
      message: 'User role updated successfully',
      data: await this.userService.changeRole(id, request.user, data),
    };
  }

  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Delete(':id/delete')
  @HttpCode(200)
  async deleteUser(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    await this.userService.deleteUser(id, request.user);
    return { status: 'success', message: 'User deleted successfully' };
  }
}
