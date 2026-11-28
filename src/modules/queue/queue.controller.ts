import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { ServiceIdParamDto } from './dto/service-id-param.dto.js';
import { QueueService } from './queue.service.js';

@Controller('queue')
@Roles(UserRole.MANAGER, UserRole.ADMIN)
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @Get('overall-status')
  async overallQueueLiveStatus(@CurrentUser('orgId') orgId: string) {
    return {
      success: true,
      data: await this.queueService.overallQueueLiveStatus(orgId),
    };
  }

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
