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
import type { AuthenticatedRequest } from '../../common/types/authenticated-request.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import { CreateStaffDto } from './dto/create-staff.dto.js';
import { UpdateStaffDto } from './dto/update-staff.dto.js';
import { StaffService } from './staff.service.js';

@Controller('staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get('profile')
  async viewProfile(@Req() request: AuthenticatedRequest) {
    return {
      status: 'success',
      data: await this.staffService.viewProfile(request.user.id),
    };
  }

  @Patch('profile/edit')
  async editProfile(
    @Req() request: AuthenticatedRequest,
    @Body() data: UpdateStaffDto,
  ) {
    return {
      status: 'success',
      message: 'Profile updated successfully',
      data: await this.staffService.updateStaff(request.user.id, request.user, data),
    };
  }

  @Post()
  async createStaff(
    @Req() request: AuthenticatedRequest,
    @Body() data: CreateStaffDto,
  ) {
    return {
      status: 'success',
      message: 'Staff created successfully',
      data: await this.staffService.createStaff(request.user.orgId, data),
    };
  }

  @Get()
  async getAllStaff(@Req() request: AuthenticatedRequest) {
    return {
      status: 'success',
      data: await this.staffService.getAllStaff(request.user.orgId),
    };
  }

  @Get(':id')
  async getStaff(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return {
      status: 'success',
      data: await this.staffService.getStaff(id, request.user.orgId),
    };
  }

  @Patch(':id/edit')
  async updateStaff(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: UpdateStaffDto,
  ) {
    return {
      status: 'success',
      message: 'Staff updated successfully',
      data: await this.staffService.updateStaff(id, request.user, data),
    };
  }

  @Patch(':id/role')
  async changeRole(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: ChangeRoleDto,
  ) {
    return {
      status: 'success',
      message: 'Staff role updated successfully',
      data: await this.staffService.changeRole(id, request.user, data),
    };
  }

  @Delete(':id/delete')
  @HttpCode(200)
  async deleteStaff(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    await this.staffService.deleteStaff(id, request.user);
    return { status: 'success', message: 'Staff deleted successfully' };
  }
}
