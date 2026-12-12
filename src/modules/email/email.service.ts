import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { EnvConfig } from '../../core/config/configuration.js';

export interface SendEmailOptions {
  to: { email: string; name: string };
  subject: string;
  htmlContent: string;
}

export interface BrevoEmailResponse {
  messageId?: string;
  messageIds?: string[];
  [key: string]: unknown;
}

interface EmailDeliveryErrorDetails {
  status?: number;
  statusCode?: string | number;
  body: unknown;
  cause?: unknown;
}

export class EmailDeliveryError extends Error {
  readonly status?: number;
  readonly statusCode?: string | number;
  readonly body: unknown;

  constructor(details: EmailDeliveryErrorDetails) {
    super(
      `Brevo email failed (status: ${details.status ?? 'n/a'}, ` +
        `statusCode: ${details.statusCode ?? 'n/a'}, ` +
        `body: ${JSON.stringify(details.body) ?? 'n/a'})`,
    );
    this.name = 'EmailDeliveryError';
    this.status = details.status;
    this.statusCode = details.statusCode;
    this.body = details.body;

    // A provider response is not a useful JS stack. Keep the stack only when
    // there was no response (DNS/timeout/connection), where it actually helps.
    this.stack =
      details.status === undefined && details.cause instanceof Error
        ? details.cause.stack
        : undefined;
  }
}

@Injectable()
export class EmailService {
  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  async sendEmail(message: SendEmailOptions): Promise<BrevoEmailResponse> {
    const sender = this.config.get('brevo.sender', { infer: true });
    const apiKey = this.config.get('brevo.apiKey', { infer: true });

    try {
      const { data } = await axios.post<BrevoEmailResponse>(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: { ...sender },
          to: [message.to],
          subject: message.subject,
          htmlContent: message.htmlContent,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'api-key': apiKey,
          },
        },
      );

      return data;
    } catch (error) {
      if (!axios.isAxiosError(error)) {
        throw error;
      }

      const body = error.response?.data as
        | { code?: string | number }
        | undefined;

      throw new EmailDeliveryError({
        status: error.response?.status,
        statusCode: body?.code,
        body: error.response?.data,
        cause: error,
      });
    }
  }
}
