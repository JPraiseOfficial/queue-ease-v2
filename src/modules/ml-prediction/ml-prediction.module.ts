import { Module } from '@nestjs/common';
import { MlPredictionController } from './ml-prediction.controller.js';
import { MlPredictionService } from './ml-prediction.service.js';

@Module({
  controllers: [MlPredictionController],
  providers: [MlPredictionService],
  exports: [MlPredictionService],
})
export class MlPredictionModule {}
