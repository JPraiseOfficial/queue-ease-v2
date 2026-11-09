import { Module } from '@nestjs/common';
import { MlPredictionModule } from '../ml-prediction/ml-prediction.module.js';
import { TicketController } from './ticket.controller.js';
import { TicketService } from './ticket.service.js';

@Module({
  imports: [MlPredictionModule],
  controllers: [TicketController],
  providers: [TicketService],
  exports: [TicketService],
})
export class TicketModule {}
