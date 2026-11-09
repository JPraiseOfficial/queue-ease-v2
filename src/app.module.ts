import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { OrganizationModule } from './modules/organization/organization.module.js';
import { QueueModule } from './modules/queue/queue.module.js';
import { ServiceModule } from './modules/services/service.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { TicketModule } from './modules/ticket/ticket.module.js';
import { MlPredictionModule } from './modules/ml-prediction/ml-prediction.module.js';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module.js';
import { InfraModule } from './core/infrastructure/infra.module.js';

@Module({
  imports: [
    InfraModule,
    OrganizationModule,
    QueueModule,
    ServiceModule,
    StaffModule,
    TicketModule,
    MlPredictionModule,
    WhatsAppModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
