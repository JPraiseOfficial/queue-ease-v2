import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcryptjs';
import type { EnvConfig } from '../../core/config/configuration.js';

@Injectable()
export class PasswordService {
  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(
      password,
      this.config.get('bcrypt.salt', { infer: true }),
    );
  }

  verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(password, passwordHash);
  }
}
