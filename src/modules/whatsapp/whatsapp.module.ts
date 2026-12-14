import { Module } from '@nestjs/common';
import { QUEUE_NAMES } from '../../core/bullmq/queue-names.constants.js';
import { bullMQregisterQueue } from '../../core/bullmq/register-queue.js';
import { TicketModule } from '../ticket/ticket.module.js';
import { WhatsAppConsumer } from './whatsapp.consumer.js';
import { WhatsAppController } from './whatsapp.controller.js';
import { WhatsAppSessionService } from './whatsapp-session.service.js';
import { WhatsAppService } from './whatsapp.service.js';

@Module({
  imports: [TicketModule, bullMQregisterQueue(QUEUE_NAMES.WHATSAPP)],
  controllers: [WhatsAppController],
  providers: [WhatsAppService, WhatsAppSessionService, WhatsAppConsumer],
})
export class WhatsAppModule {}
