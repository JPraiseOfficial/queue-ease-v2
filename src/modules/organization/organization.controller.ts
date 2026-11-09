import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request.js';
import { UpdateOrganizationDto } from './dto/update-organization.dto.js';
import { OrganizationService } from './organization.service.js';

@Controller('org')
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Get()
  async getOrganization(@Req() request: AuthenticatedRequest) {
    return {
      status: 'success',
      data: await this.organizationService.getOrganization(request.user.orgId),
    };
  }

  @Patch('edit')
  async updateOrganization(
    @Req() request: AuthenticatedRequest,
    @Body() data: UpdateOrganizationDto,
  ) {
    return {
      status: 'success',
      message: 'Organization updated successfully',
      data: await this.organizationService.updateOrganization(
        request.user.orgId,
        data,
      ),
    };
  }

  @Delete('delete')
  @HttpCode(200)
  async deleteOrganization(@Req() request: AuthenticatedRequest) {
    await this.organizationService.deleteOrganization(request.user.orgId);
    return { status: 'success', message: 'Organization deleted successfully' };
  }
}
