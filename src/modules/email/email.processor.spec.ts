import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { MockInstance } from 'vitest';
import { EMAIL_JOB_NAMES } from './email.constants.js';
import { EmailProcessor } from './email.processor.js';
import { EmailDeliveryError, type EmailService } from './email.service.js';
import type { EmailTemplateService } from './email-template.service.js';

describe('EmailProcessor', () => {
  let processor: EmailProcessor;
  let errorSpy: MockInstance;
  const templateService = {
    buildVerificationEmail: vi.fn(),
    buildPasswordResetEmail: vi.fn(),
  };
  const emailService = { sendEmail: vi.fn() };

  const createJob = (
    name: string,
    data: Record<string, unknown>,
    overrides: Partial<Job> = {},
  ): Job =>
    ({
      name,
      data,
      attemptsMade: 1,
      opts: { attempts: 1 },
      ...overrides,
    }) as Job;

  const sendCases = [
    {
      jobName: EMAIL_JOB_NAMES.VERIFICATION,
      builder: 'buildVerificationEmail' as const,
      content: {
        subject: 'Verify your email address',
        htmlContent: '<p>verify</p>',
      },
      data: {
        email: 'jane@example.com',
        name: 'Jane',
        token: 'verify-token',
      },
    },
    {
      jobName: EMAIL_JOB_NAMES.PASSWORD_RESET,
      builder: 'buildPasswordResetEmail' as const,
      content: {
        subject: 'Reset your password',
        htmlContent: '<p>reset</p>',
      },
      data: {
        email: 'jane@example.com',
        name: 'Jane',
        token: 'reset-token',
      },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    emailService.sendEmail.mockReset();
    errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    processor = new EmailProcessor(
      templateService as unknown as EmailTemplateService,
      emailService as unknown as EmailService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(sendCases)(
    '$jobName sends and returns the Brevo response',
    async ({ jobName, builder, content, data }) => {
      templateService[builder].mockReturnValue(content);
      emailService.sendEmail.mockResolvedValue({ messageId: 'brevo-id' });

      await expect(
        processor.process(createJob(jobName, data)),
      ).resolves.toEqual({ messageId: 'brevo-id' });

      expect(templateService[builder]).toHaveBeenCalledWith(
        data.name,
        data.token,
      );
      expect(emailService.sendEmail).toHaveBeenCalledWith({
        to: { email: data.email, name: data.name },
        ...content,
      });
    },
  );

  it('propagates send failures so BullMQ can retry', async () => {
    const failure = new Error('Brevo unavailable');
    templateService.buildVerificationEmail.mockReturnValue({
      subject: 'Verify your email address',
      htmlContent: '<p>verify</p>',
    });
    emailService.sendEmail.mockRejectedValue(failure);

    await expect(
      processor.process(
        createJob(EMAIL_JOB_NAMES.VERIFICATION, {
          email: 'jane@example.com',
          name: 'Jane',
          token: 'verify-token',
        }),
      ),
    ).rejects.toBe(failure);
  });

  it('does not log while retries remain', () => {
    const job = createJob(
      EMAIL_JOB_NAMES.VERIFICATION,
      { email: 'jane@example.com' },
      { attemptsMade: 2, opts: { attempts: 5 } },
    );

    processor.onFailed(job, new Error('temporary failure'));

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs a provider response failure without a stack', () => {
    const body = { code: 'unauthorized', message: 'Key not found' };
    const job = createJob(
      EMAIL_JOB_NAMES.VERIFICATION,
      { email: 'jane@example.com' },
      { attemptsMade: 3, opts: { attempts: 3 } },
    );

    processor.onFailed(
      job,
      new EmailDeliveryError({
        status: 401,
        statusCode: 'unauthorized',
        body,
      }),
    );

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, stack] = errorSpy.mock.calls[0] as [string, unknown];
    expect(message).toContain(
      'Sending verification email failed for jane@example.com',
    );
    expect(message).toContain('status: 401');
    expect(message).toContain('statusCode: unauthorized');
    expect(message).toContain(JSON.stringify(body));
    expect(stack).toBeUndefined();
  });

  it('logs a no-response failure with the stack', () => {
    const cause = new Error('connect ECONNREFUSED');
    const job = createJob(
      EMAIL_JOB_NAMES.PASSWORD_RESET,
      { email: 'jane@example.com' },
      { attemptsMade: 1, opts: { attempts: 1 } },
    );

    processor.onFailed(
      job,
      new EmailDeliveryError({ body: undefined, cause }),
    );

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, stack] = errorSpy.mock.calls[0] as [string, unknown];
    expect(message).toContain(
      'Sending password reset email failed for jane@example.com',
    );
    expect(stack).toBe(cause.stack);
  });

  it('logs a non-Brevo failure with the stack', () => {
    const failure = new Error('template rendering failed');
    const job = createJob(
      EMAIL_JOB_NAMES.VERIFICATION,
      { email: 'jane@example.com' },
      { attemptsMade: 1, opts: { attempts: 1 } },
    );

    processor.onFailed(job, failure);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [message, stack] = errorSpy.mock.calls[0] as [string, unknown];
    expect(message).toContain(
      'Sending verification email failed for jane@example.com',
    );
    expect(message).toContain('template rendering failed');
    expect(stack).toBe(failure.stack);
  });
});
