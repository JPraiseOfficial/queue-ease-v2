import { BullModule } from '@nestjs/bullmq';
import type { QueueName } from './queue-names.constants.js';

export function bullMQregisterQueue(name: QueueName) {
  return BullModule.registerQueue({ name });
}
