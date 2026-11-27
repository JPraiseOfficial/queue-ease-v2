import { Controller, Get, Param, Req } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { ServiceIdParamDto } from './dto/service-id-param.dto.js';
import { QueueService } from './queue.service.js';

@Controller('queue')
@Roles(UserRole.MANAGER, UserRole.ADMIN)
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @Get('overall-status')
  async overallQueueLiveStatus(@Req() request: AuthenticatedRequest) {
    return {
      success: true,
      data: await this.queueService.overallQueueLiveStatus(request.user.orgId),
    };
  }

  @Get('status/:serviceId')
  async serviceQueueLiveStatus(
    @Req() request: AuthenticatedRequest,
    @Param() params: ServiceIdParamDto,
  ) {
    return {
      success: true,
      data: await this.queueService.serviceQueueLiveStatus(
        request.user.orgId,
        params.serviceId,
      ),
    };
  }
}
