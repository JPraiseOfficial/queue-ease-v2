import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { OrganizationModule } from './modules/organization/organization.module.js';
import { QueueModule } from './modules/queue/queue.module.js';
import { ServiceModule } from './modules/services/service.module.js';
import { UserModule } from './modules/user/user.module.js';
import { TicketModule } from './modules/ticket/ticket.module.js';
import { MlPredictionModule } from './modules/ml-prediction/ml-prediction.module.js';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module.js';
import { InfraModule } from './core/infrastructure/infra.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './modules/auth/guards/auth.guard.js';
import { RolesGuard } from './modules/auth/guards/roles.guard.js';

@Module({
  imports: [
    InfraModule,
    OrganizationModule,
    QueueModule,
    ServiceModule,
    UserModule,
    TicketModule,
    MlPredictionModule,
    WhatsAppModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
