import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import type { EnvConfig } from '../config/configuration.js';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>) => {
        const password = configService.get('redis.password', { infer: true });
        return {
          connection: {
            host: configService.get('redis.host', { infer: true }),
            port: configService.get('redis.port', { infer: true }),
            ...(password ? { password } : {}),
          },
          prefix: configService.get('app.name', { infer: true }),
        };
      },
    }),
  ],
  exports: [BullModule],
})
export class BullmqModule {}
