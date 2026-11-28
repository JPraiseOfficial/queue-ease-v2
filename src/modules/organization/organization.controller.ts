import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UpdateOrganizationDto } from './dto/update-organization.dto.js';
import { OrganizationService } from './organization.service.js';
import { UserRole } from '../../../generated/prisma/enums.js';

@Controller('org')
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Get()
  async getOrganization(@CurrentUser('orgId') orgId: string) {
    return {
      status: 'success',
      data: await this.organizationService.getOrganization(orgId),
    };
  }

  @Roles(UserRole.MANAGER)
  @Patch('edit')
  async updateOrganization(
    @CurrentUser('orgId') orgId: string,
    @Body() data: UpdateOrganizationDto,
  ) {
    return {
      status: 'success',
      message: 'Organization updated successfully',
      data: await this.organizationService.updateOrganization(orgId, data),
    };
  }

  @Roles(UserRole.MANAGER)
  @Delete('delete')
  @HttpCode(200)
  async deleteOrganization(@CurrentUser('orgId') orgId: string) {
    await this.organizationService.deleteOrganization(orgId);
    return { status: 'success', message: 'Organization deleted successfully' };
  }
}
