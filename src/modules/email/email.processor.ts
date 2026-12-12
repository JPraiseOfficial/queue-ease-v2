import { Logger } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../../core/bullmq/queue-names.constants.js';
import { EMAIL_JOB_LABELS, EMAIL_JOB_NAMES } from './email.constants.js';
import {
  EmailDeliveryError,
  EmailService,
  type BrevoEmailResponse,
} from './email.service.js';
import { EmailTemplateService } from './email-template.service.js';
import type {
  PasswordResetEmailJobData,
  VerificationEmailJobData,
} from './email.types.js';

@Processor(QUEUE_NAMES.EMAIL)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    private readonly emailTemplateService: EmailTemplateService,
    private readonly emailService: EmailService,
  ) {
    super();
  }

  process(job: Job): Promise<BrevoEmailResponse> {
    switch (job.name) {
      case EMAIL_JOB_NAMES.VERIFICATION: {
        const { email, name, token } = job.data as VerificationEmailJobData;
        return this.emailService.sendEmail({
          to: { email, name },
          ...this.emailTemplateService.buildVerificationEmail(name, token),
        });
      }
      case EMAIL_JOB_NAMES.PASSWORD_RESET: {
        const { email, name, token } = job.data as PasswordResetEmailJobData;
        return this.emailService.sendEmail({
          to: { email, name },
          ...this.emailTemplateService.buildPasswordResetEmail(name, token),
        });
      }
      default:
        throw new Error(`Unknown email job: ${job.name}`);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error): void {
    const attempts = job.opts?.attempts ?? 1;
    if (job.attemptsMade < attempts) {
      return; // still retrying
    }

    const data = job.data as { email?: unknown };
    const email = typeof data.email === 'string' ? data.email : 'unknown';
    const type = EMAIL_JOB_LABELS[job.name] ?? 'email';
    const message = `Sending ${type} failed for ${email} | ${error.message}`;

    if (!(error instanceof EmailDeliveryError) || error.status === undefined) {
      this.logger.error(message, error.stack);
      return;
    }

    this.logger.error(message);
  }
}
