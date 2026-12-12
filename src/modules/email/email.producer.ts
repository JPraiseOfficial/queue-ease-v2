import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { QUEUE_NAMES } from '../../core/bullmq/queue-names.constants.js';
import { EMAIL_JOB_NAMES, EMAIL_JOB_OPTIONS } from './email.constants.js';
import type {
  PasswordResetEmailJobData,
  VerificationEmailJobData,
} from './email.types.js';

@Injectable()
export class EmailProducer {
  constructor(
    @InjectQueue(QUEUE_NAMES.EMAIL)
    private readonly emailQueue: Queue,
  ) {}

  enqueueVerificationEmail(
    data: VerificationEmailJobData,
  ): Promise<Job<VerificationEmailJobData>> {
    return this.emailQueue.add(
      EMAIL_JOB_NAMES.VERIFICATION,
      data,
      EMAIL_JOB_OPTIONS,
    );
  }

  enqueuePasswordResetEmail(
    data: PasswordResetEmailJobData,
  ): Promise<Job<PasswordResetEmailJobData>> {
    return this.emailQueue.add(
      EMAIL_JOB_NAMES.PASSWORD_RESET,
      data,
      EMAIL_JOB_OPTIONS,
    );
  }
}
