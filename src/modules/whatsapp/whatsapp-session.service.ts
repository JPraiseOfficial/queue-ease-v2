import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { EnvConfig } from '../../core/config/configuration.js';
import {
  WHATSAPP_SESSION_TTL_SECONDS,
  whatsappSessionKey,
} from './whatsapp.constants.js';
import type { WhatsAppSession } from './whatsapp.types.js';

@Injectable()
export class WhatsAppSessionService implements OnModuleDestroy {
  private readonly logger = new Logger(WhatsAppSessionService.name);
  private readonly client: Redis;

  constructor(config: ConfigService<EnvConfig, true>) {
    const password = config.get('redis.password', { infer: true });
    this.client = new Redis({
      host: config.get('redis.host', { infer: true }),
      port: config.get('redis.port', { infer: true }),
      ...(password ? { password } : {}),
    });
  }

  async get(from: string): Promise<WhatsAppSession | null> {
    const raw = await this.client.get(whatsappSessionKey(from));
    if (!raw) return null;

    try {
      const parsed: unknown = JSON.parse(raw);
      return this.isSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  async set(from: string, session: WhatsAppSession): Promise<void> {
    await this.client.set(
      whatsappSessionKey(from),
      JSON.stringify(session),
      'EX',
      WHATSAPP_SESSION_TTL_SECONDS,
    );
  }

  async del(from: string): Promise<void> {
    await this.client.del(whatsappSessionKey(from));
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch (error) {
      this.logger.warn(
        'Failed to close WhatsApp session Redis client',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private isSession(value: unknown): value is WhatsAppSession {
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      typeof (value as { step?: unknown }).step === 'string'
    );
  }
}
