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
import { CreateServiceDto } from './dto/create-service.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';
import { ServiceService } from './service.service.js';

@Controller('service')
@Roles(UserRole.MANAGER, UserRole.ADMIN)
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @Post()
  async createService(
    @Req() request: AuthenticatedRequest,
    @Body() data: CreateServiceDto,
  ) {
    return {
      status: 'success',
      message: 'Service created successfully',
      data: await this.serviceService.createService(request.user.orgId, data),
    };
  }

  @Get()
  async getAllServices(@Req() request: AuthenticatedRequest) {
    return {
      status: 'success',
      data: await this.serviceService.getAllServices(request.user.orgId),
    };
  }

  @Get(':id')
  async getService(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return {
      status: 'success',
      data: await this.serviceService.getService(id, request.user.orgId),
    };
  }

  @Patch(':id/edit')
  async updateService(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() data: UpdateServiceDto,
  ) {
    return {
      status: 'success',
      message: 'Service updated successfully',
      data: await this.serviceService.updateService(
        id,
        request.user.orgId,
        data,
      ),
    };
  }

  @Delete(':id/delete')
  @HttpCode(200)
  async deleteService(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    await this.serviceService.deleteService(id, request.user.orgId);
    return { status: 'success', message: 'Service deleted successfully' };
  }
}
