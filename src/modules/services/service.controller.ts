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
import { UserRole } from '../../../generated/prisma/enums.js';
import { CreateServiceDto } from './dto/create-service.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';
import { ServiceService } from './service.service.js';
import {
  ServiceEnvelopeDto,
  ServiceListEnvelopeDto,
  ServiceMutationResponseDto,
} from './dto/service-response.dto.js';
import { MessageResponseDto } from '../../core/swagger/dto/message-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';

@ApiTags('Services')
@ApiBearerAuth('bearerAuth')
@Controller('service')
@Roles(UserRole.MANAGER, UserRole.ADMIN)
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @ApiOperation({
    summary: 'Create a service',
    description:
      'Creates a service and its queue configuration for the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiResponse({
    status: 201,
    description: 'Service created successfully.',
    type: ServiceMutationResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 409)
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

  @ApiOperation({
    summary: 'List services',
    description:
      'Returns all services belonging to the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiResponse({
    status: 200,
    description: 'Services retrieved successfully.',
    type: ServiceListEnvelopeDto,
  })
  @ApiErrorResponses(401, 403)
  @Get()
  async getAllServices(@CurrentUser('orgId') orgId: string) {
    return {
      status: 'success',
      data: await this.serviceService.getAllServices(orgId),
    };
  }

  @ApiOperation({
    summary: 'Get a service',
    description:
      'Returns one service that belongs to the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'Service UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'Service retrieved successfully.',
    type: ServiceEnvelopeDto,
  })
  @ApiErrorResponses(401, 403, 404)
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

  @ApiOperation({
    summary: 'Update a service',
    description:
      'Updates service details, schedule, or active status. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'Service UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'Service updated successfully.',
    type: ServiceMutationResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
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

  @ApiOperation({
    summary: 'Delete a service',
    description:
      'Deletes a service that belongs to the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: String,
    format: 'uuid',
    description: 'Service UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'Service deleted successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(401, 403, 404)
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
