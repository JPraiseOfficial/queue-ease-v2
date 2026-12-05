import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { EnvConfig } from '../../core/config/configuration.js';

@Injectable()
export class AuthEmailService {
  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  async sendVerificationEmail(
    email: string,
    name: string,
    token: string,
  ): Promise<void> {
    const appUrl = this.config.get('app.url', { infer: true });
    const verificationLink = `${appUrl}/api/auth/verify-email?token=${token}`;

    await this.sendEmail({
      email,
      name,
      subject: 'Verify your email address',
      htmlContent: `<h2>Hi ${name},</h2><p>Please verify your email address using the link below:</p><a href="${verificationLink}">Verify Email</a><p>This link expires in 30 minutes.</p>`,
    });
  }

  async sendPasswordResetEmail(
    email: string,
    name: string,
    token: string,
  ): Promise<void> {
    const appUrl = this.config.get('app.url', { infer: true });
    const resetLink = `${appUrl}/api/auth/reset-password?token=${token}`;

    await this.sendEmail({
      email,
      name,
      subject: 'Reset your password',
      htmlContent: `<h2>Hi ${name},</h2><p>Use the link below to reset your password:</p><a href="${resetLink}">Reset Password</a><p>This link expires in 30 minutes.</p>`,
    });
  }

  private async sendEmail(data: {
    email: string;
    name: string;
    subject: string;
    htmlContent: string;
  }): Promise<void> {
    const sender = this.config.get('brevo.sender', { infer: true });
    const apiKey = this.config.get('brevo.apiKey', { infer: true });

    await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: { name: 'QueueEase', email: sender },
        to: [{ email: data.email, name: data.name }],
        subject: data.subject,
        htmlContent: data.htmlContent,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
      },
    );
  }
}
