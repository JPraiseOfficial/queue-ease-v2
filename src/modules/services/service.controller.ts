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
    @CurrentUser('orgId') orgId: string,
    @Body() data: CreateServiceDto,
  ) {
    return {
      status: 'success',
      message: 'Service created successfully',
      data: await this.serviceService.createService(orgId, data),
    };
  }

  @Get()
  async getAllServices(@CurrentUser('orgId') orgId: string) {
    return {
      status: 'success',
      data: await this.serviceService.getAllServices(orgId),
    };
  }

  @Get(':id')
  async getService(
    @CurrentUser('orgId') orgId: string,
    @Param('id') id: string,
  ) {
    return {
      status: 'success',
      data: await this.serviceService.getService(id, orgId),
    };
  }

  @Patch(':id/edit')
  async updateService(
    @CurrentUser('orgId') orgId: string,
    @Param('id') id: string,
    @Body() data: UpdateServiceDto,
  ) {
    return {
      status: 'success',
      message: 'Service updated successfully',
      data: await this.serviceService.updateService(id, orgId, data),
    };
  }

  @Delete(':id/delete')
  @HttpCode(200)
  async deleteService(
    @CurrentUser('orgId') orgId: string,
    @Param('id') id: string,
  ) {
    await this.serviceService.deleteService(id, orgId);
    return { status: 'success', message: 'Service deleted successfully' };
  }
}
