import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UpdateOrganizationDto } from './dto/update-organization.dto.js';
import { OrganizationService } from './organization.service.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import {
  OrganizationEnvelopeDto,
  OrganizationMutationResponseDto,
} from './dto/organization-response.dto.js';
import { MessageResponseDto } from '../../core/swagger/dto/message-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';

@ApiTags('Organization')
@ApiBearerAuth('bearerAuth')
@Controller('org')
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  @ApiOperation({
    summary: 'Get the current organization',
    description:
      'Returns the organization associated with the authenticated user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Organization retrieved successfully.',
    type: OrganizationEnvelopeDto,
  })
  @ApiErrorResponses(401, 404)
  @Get()
  async getOrganization(@CurrentUser('orgId') orgId: string) {
    return {
      status: 'success',
      data: await this.organizationService.getOrganization(orgId),
    };
  }

  @ApiOperation({
    summary: 'Update the current organization',
    description:
      'Updates organization profile fields. Requires the MANAGER role.',
  })
  @ApiResponse({
    status: 200,
    description: 'Organization updated successfully.',
    type: OrganizationMutationResponseDto,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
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

  @ApiOperation({
    summary: 'Delete the current organization',
    description:
      'Deletes the authenticated user organization. Requires the MANAGER role.',
  })
  @ApiResponse({
    status: 200,
    description: 'Organization deleted successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(401, 403, 404)
  @Roles(UserRole.MANAGER)
  @Delete('delete')
  @HttpCode(200)
  async deleteOrganization(@CurrentUser('orgId') orgId: string) {
    await this.organizationService.deleteOrganization(orgId);
    return { status: 'success', message: 'Organization deleted successfully' };
  }
}
