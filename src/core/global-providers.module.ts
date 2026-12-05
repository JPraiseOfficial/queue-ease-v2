import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from '../modules/auth/guards/auth.guard.js';
import { RolesGuard } from '../modules/auth/guards/roles.guard.js';

@Module({
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class GlobalProvidersModule {}
