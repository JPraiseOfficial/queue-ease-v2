import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from '../config/configuration.js';
import { validate } from '../config/env.validation.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BullmqModule } from '../bullmq/bullmq.module.js';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate,
    }),
    PrismaModule,
    BullmqModule,
  ],
  exports: [ConfigModule, PrismaModule, BullmqModule],
})
export class InfraModule {}
