import {
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { CitizenJoinDto, GetPredictionDto } from './dto/get-prediction.dto.js';
import { MlPredictionService } from './ml-prediction.service.js';
import { PredictionResponseDto } from './dto/prediction-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';
import { Throttle } from '@nestjs/throttler';
import {
  RATE_LIMIT_POLICIES,
  RateLimitTrackers,
} from '../../core/rate-limit/rate-limit.policies.js';

@ApiTags('Predictions')
@ApiBearerAuth('bearerAuth')
@Controller('prediction')
export class MlPredictionController {
  constructor(private readonly predictionService: MlPredictionService) {}

  @ApiOperation({
    summary: 'Join a queue with a prediction',
    description:
      'Creates a live queue booking for the supplied organization and returns the predicted queue position and wait time from the prediction integration.',
  })
  @ApiResponse({
    status: 201,
    description: 'Citizen joined the queue successfully.',
    type: PredictionResponseDto,
  })
  @ApiErrorResponses(400, 401, 500, 502)
  @Post('join')
  @HttpCode(201)
  @Throttle(RATE_LIMIT_POLICIES.predictionJoin.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.predictionJoin.trackers)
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

  @ApiOperation({
    summary: 'Get a queue prediction',
    description:
      'Returns a queue position and wait-time prediction for the authenticated user organization.',
  })
  @ApiResponse({
    status: 200,
    description: 'Queue prediction generated successfully.',
    type: PredictionResponseDto,
  })
  @ApiErrorResponses(400, 401, 500, 502)
  @Post()
  @HttpCode(200)
  async getPrediction(
    @CurrentUser('orgId') orgId: string,
    @Body() data: GetPredictionDto,
  ) {
    return {
      status: 'success',
      message: 'Queue prediction generated successfully',
      data: await this.predictionService.processQueuePrediction(orgId, data),
    };
  }
}
