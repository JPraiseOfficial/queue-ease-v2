import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../core/config/configuration.js';
import { EmailTemplateService } from './email-template.service.js';

describe('EmailTemplateService', () => {
  let service: EmailTemplateService;

  beforeEach(() => {
    const config = {
      get: vi.fn().mockReturnValue('https://api.queueease.test'),
    };

    service = new EmailTemplateService(
      config as unknown as ConfigService<EnvConfig, true>,
    );
  });

  it('builds the verification subject and link', () => {
    const content = service.buildVerificationEmail('Jane', 'verify-token');

    expect(content.subject).toBe('Verify your email address');
    expect(content.htmlContent).toContain(
      'https://api.queueease.test/api/auth/verify-email?token=verify-token',
    );
    expect(content.htmlContent).toContain('Jane');
  });

  it('builds the password reset subject and link', () => {
    const content = service.buildPasswordResetEmail('Jane', 'reset-token');

    expect(content.subject).toBe('Reset your password');
    expect(content.htmlContent).toContain(
      'https://api.queueease.test/api/auth/reset-password?token=reset-token',
    );
    expect(content.htmlContent).toContain('Jane');
  });
});
