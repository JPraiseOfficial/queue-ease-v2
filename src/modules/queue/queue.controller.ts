import { Controller, Get, Param } from '@nestjs/common';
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
import { ServiceIdParamDto } from './dto/service-id-param.dto.js';
import { QueueService } from './queue.service.js';
import {
  OverallQueueStatusEnvelopeDto,
  ServiceQueueStatusEnvelopeDto,
} from './dto/queue-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';

@ApiTags('Queue')
@ApiBearerAuth('bearerAuth')
@Controller('queue')
@Roles(UserRole.MANAGER, UserRole.ADMIN)
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @ApiOperation({
    summary: 'Get overall live queue status',
    description:
      'Returns today’s aggregate queue stats and a per-service snapshot for the authenticated organization. Requires MANAGER or ADMIN.',
  })
  @ApiResponse({
    status: 200,
    description: 'Overall queue status retrieved successfully.',
    type: OverallQueueStatusEnvelopeDto,
  })
  @ApiErrorResponses(401, 403)
  @Get('overall-status')
  async overallQueueLiveStatus(@CurrentUser('orgId') orgId: string) {
    return {
      success: true,
      data: await this.queueService.overallQueueLiveStatus(orgId),
    };
  }

  @ApiOperation({
    summary: 'Get live queue status for a service',
    description:
      'Returns queue metrics, pending tickets, ongoing tickets, and recent completed tickets for one service. Requires MANAGER or ADMIN.',
  })
  @ApiParam({
    name: 'serviceId',
    required: true,
    type: String,
    format: 'uuid',
    description: 'Service UUID.',
  })
  @ApiResponse({
    status: 200,
    description: 'Service queue status retrieved successfully.',
    type: ServiceQueueStatusEnvelopeDto,
  })
  @ApiErrorResponses(400, 401, 403, 404)
  @Get('status/:serviceId')
  async serviceQueueLiveStatus(
    @CurrentUser('orgId') orgId: string,
    @Param() params: ServiceIdParamDto,
  ) {
    return {
      success: true,
      data: await this.queueService.serviceQueueLiveStatus(
        orgId,
        params.serviceId,
      ),
    };
  }
}
