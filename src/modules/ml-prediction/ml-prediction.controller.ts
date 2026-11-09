import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request.js';
import { CitizenJoinDto, GetPredictionDto } from './dto/get-prediction.dto.js';
import { MlPredictionService } from './ml-prediction.service.js';

@Controller('prediction')
export class MlPredictionController {
  constructor(private readonly predictionService: MlPredictionService) {}

  @Post('join')
  @HttpCode(201)
  async citizenJoinQueue(@Body() data: CitizenJoinDto) {
    const { orgId, ...bookingData } = data;
    return {
      status: 'success',
      message: 'Citizen successfully joined the queue',
      data: await this.predictionService.processQueuePrediction(
        orgId,
        bookingData,
      ),
    };
  }

  @Post()
  @HttpCode(200)
  async getPrediction(
    @Req() request: AuthenticatedRequest,
    @Body() data: GetPredictionDto,
  ) {
    return {
      status: 'success',
      message: 'Queue prediction generated successfully',
      data: await this.predictionService.processQueuePrediction(
        request.user.orgId,
        data,
      ),
    };
  }
}
