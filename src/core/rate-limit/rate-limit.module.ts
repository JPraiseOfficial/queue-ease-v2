import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule, type ThrottlerOptions } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { EnvConfig } from '../config/configuration.js';

export const RATE_LIMIT_MEDIUM_TTL = 60_000;
export const RATE_LIMIT_MEDIUM_LIMIT = 30;
export const RATE_LIMIT_LONG_TTL = 3_600_000;
export const RATE_LIMIT_LONG_LIMIT = 1000;

export const RATE_LIMIT_GLOBAL_THROTTLERS: ThrottlerOptions[] = [
  {
    name: 'medium',
    ttl: RATE_LIMIT_MEDIUM_TTL,
    limit: RATE_LIMIT_MEDIUM_LIMIT,
  },
  {
    name: 'long',
    ttl: RATE_LIMIT_LONG_TTL,
    limit: RATE_LIMIT_LONG_LIMIT,
  },
];

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) => {
        const password = config.get('redis.password', { infer: true });
        return {
          throttlers: RATE_LIMIT_GLOBAL_THROTTLERS.map((throttler) => ({
            ...throttler,
          })),
          storage: new ThrottlerStorageRedisService({
            host: config.get('redis.host', { infer: true }),
            port: config.get('redis.port', { infer: true }),
            ...(password ? { password } : {}),
          }),
          skipIf: () =>
            config.get('app.env', { infer: true }) === 'test',
        };
      },
    }),
  ],
  exports: [ThrottlerModule],
})
export class RateLimitModule {}
