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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserService } from './user.service.js';
import {
  UserEnvelopeDto,
  UserListEnvelopeDto,
  UserUpdateResponseDto,
} from './dto/user-response.dto.js';
import { MessageResponseDto } from '../../core/swagger/dto/message-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';

@ApiTags('Users')
@ApiBearerAuth('bearerAuth')
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @ApiOperation({
    summary: 'View own profile',
    description:
      'Returns the authenticated user’s profile and assigned service.',
  })
  @ApiResponse({
    status: 200,
    description: 'Profile retrieved successfully.',
    type: UserEnvelopeDto,
  })
  @ApiErrorResponses(401, 404)
  @Get('profile')
  async viewProfile(@CurrentUser('id') userId: string) {
    return {
      status: 'success',
      data: await this.userService.viewProfile(userId),
    };
  }

  @ApiOperation({
    summary: 'Edit own profile',
    description:
      'Updates the authenticated user’s name, phone, or service assignment. Requires MANAGER or ADMIN.',
  })
  @ApiResponse({
    status: 200,
    description: 'Profile updated successfully.',
    type: UserUpdateResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 404)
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

  @ApiOperation({
    summary: 'Create a user',
    description:
      'Creates an ADMIN or STAFF user in the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiResponse({
    status: 201,
    description: 'User created successfully.',
    type: UserUpdateResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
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

  @ApiOperation({
    summary: 'List users',
    description:
      'Returns all users in the authenticated organization with their assigned service. Requires MANAGER or ADMIN.',
  })
  @ApiResponse({
    status: 200,
    description: 'Users retrieved successfully.',
    type: UserListEnvelopeDto,
  })
  @ApiErrorResponses(401, 403)
  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Get()
  async getAllUsers(@CurrentUser('orgId') orgId: string) {
    return {
      status: 'success',
      data: await this.userService.getAllUsers(orgId),
    };
  }

  @ApiOperation({
    summary: 'Get a user',
    description:
      'Returns one user from the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'User UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'User retrieved successfully.',
    type: UserEnvelopeDto,
  })
  @ApiErrorResponses(401, 403, 404)
  @Roles(UserRole.MANAGER, UserRole.ADMIN)
  @Get(':id')
  async getUser(@CurrentUser('orgId') orgId: string, @Param('id') id: string) {
    return {
      status: 'success',
      data: await this.userService.getUser(id, orgId),
    };
  }

  @ApiOperation({
    summary: 'Update a user',
    description:
      'Updates a user in the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'User UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'User updated successfully.',
    type: UserUpdateResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 404)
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

  @ApiOperation({
    summary: 'Change a user role',
    description:
      'Changes a STAFF user to ADMIN or ADMIN to STAFF. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'User UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'User role updated successfully.',
    type: UserUpdateResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 404)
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

  @ApiOperation({
    summary: 'Delete a user',
    description:
      'Deletes a user from the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'User UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'User deleted successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(401, 403, 404)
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
