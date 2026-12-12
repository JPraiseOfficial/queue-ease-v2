import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../core/config/configuration.js';
import type { EmailContent } from './email.types.js';

@Injectable()
export class EmailTemplateService {
  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  buildVerificationEmail(name: string, token: string): EmailContent {
    const appUrl = this.config.get('app.url', { infer: true });
    const verificationLink = `${appUrl}/api/auth/verify-email?token=${token}`;

    return {
      subject: 'Verify your email address',
      htmlContent: `<h2>Hi ${name},</h2><p>Please verify your email address using the link below:</p><a href="${verificationLink}">Verify Email</a><p>This link expires in 30 minutes.</p>`,
    };
  }

  buildPasswordResetEmail(name: string, token: string): EmailContent {
    const appUrl = this.config.get('app.url', { infer: true });
    const resetLink = `${appUrl}/api/auth/reset-password?token=${token}`;

    return {
      subject: 'Reset your password',
      htmlContent: `<h2>Hi ${name},</h2><p>Use the link below to reset your password:</p><a href="${resetLink}">Reset Password</a><p>This link expires in 30 minutes.</p>`,
    };
  }
}
