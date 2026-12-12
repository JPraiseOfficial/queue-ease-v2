import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { MockInstance } from 'vitest';
import { EmailDeliveryError, EmailService } from './email.service.js';

describe('EmailService', () => {
  let service: EmailService;
  let config: { get: ReturnType<typeof vi.fn> };
  let postSpy: MockInstance<typeof axios.post>;

  const message = {
    to: { email: 'jane@example.com', name: 'Jane' },
    subject: 'Verify your email address',
    htmlContent: '<p>Hello</p>',
  };

  beforeEach(async () => {
    config = {
      get: vi.fn((key: string) => {
        if (key === 'brevo.sender')
          return { name: 'QueueEase', email: 'sender@example.com' };
        if (key === 'brevo.apiKey') return 'brevo-api-key';
        return undefined;
      }),
    };
    postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: {} } as never);

    const module: TestingModule = await Test.createTestingModule({
      providers: [EmailService, { provide: ConfigService, useValue: config }],
    }).compile();

    service = module.get<EmailService>(EmailService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends the configured payload and returns the Brevo response', async () => {
    postSpy.mockResolvedValueOnce({
      data: { messageId: '<brevo-message-id>' },
    } as never);

    await expect(service.sendEmail(message)).resolves.toEqual({
      messageId: '<brevo-message-id>',
    });

    expect(postSpy).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: { name: 'QueueEase', email: 'sender@example.com' },
        to: [{ email: 'jane@example.com', name: 'Jane' }],
        subject: 'Verify your email address',
        htmlContent: '<p>Hello</p>',
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'api-key': 'brevo-api-key',
        },
      },
    );
  });

  it('wraps a Brevo response error with status, provider code, and body', async () => {
    const body = { code: 'unauthorized', message: 'Key not found' };
    postSpy.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 401'), {
        isAxiosError: true,
        config: { headers: { 'api-key': 'brevo-api-key' } },
        response: { status: 401, data: body },
      }) as never,
    );

    const failure = await service.sendEmail(message).catch((error: unknown) => {
      return error;
    });

    expect(failure).toBeInstanceOf(EmailDeliveryError);
    expect(failure).toMatchObject({
      status: 401,
      statusCode: 'unauthorized',
      body,
    });
    expect((failure as Error).stack).toBeUndefined();
    expect(JSON.stringify(failure)).not.toContain('brevo-api-key');
  });

  it('keeps the original stack when the request gets no response', async () => {
    const networkError = Object.assign(new Error('connect ECONNREFUSED'), {
      isAxiosError: true,
      response: undefined,
    });
    postSpy.mockRejectedValueOnce(networkError as never);

    const failure = await service.sendEmail(message).catch((error: unknown) => {
      return error;
    });

    expect(failure).toBeInstanceOf(EmailDeliveryError);
    expect(failure).toMatchObject({ status: undefined, body: undefined });
    expect((failure as Error).stack).toBe(networkError.stack);
  });

  it('rethrows non-Axios errors unchanged', async () => {
    const failure = new Error('unexpected failure');
    postSpy.mockRejectedValueOnce(failure as never);

    await expect(service.sendEmail(message)).rejects.toBe(failure);
  });
});
