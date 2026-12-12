import { Module } from '@nestjs/common';
import { QUEUE_NAMES } from '../../core/bullmq/queue-names.constants.js';
import { EmailProducer } from './email.producer.js';
import { EmailProcessor } from './email.processor.js';
import { EmailService } from './email.service.js';
import { EmailTemplateService } from './email-template.service.js';
import { bullMQregisterQueue } from '../../core/bullmq/register-queue.js';

@Module({
  imports: [bullMQregisterQueue(QUEUE_NAMES.EMAIL)],
  controllers: [],
  providers: [
    EmailService,
    EmailTemplateService,
    EmailProducer,
    EmailProcessor,
  ],
  exports: [EmailProducer],
})
export class EmailModule {}
