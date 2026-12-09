import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { NotFoundException } from '@nestjs/common';
import type { EnvConfig } from '../../core/config/configuration.js';
import { TicketService } from '../ticket/ticket.service.js';
import { WhatsAppWebhookDto } from './dto/whatsapp-webhook.dto.js';

type WhatsAppSession = {
  step: 'select_org' | 'select_service' | 'enter_name' | 'confirm';
  orgId?: string;
  serviceId?: string;
  name?: string;
};

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly sessions = new Map<string, WhatsAppSession>();

  constructor(
    private readonly ticketService: TicketService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  async verifyWebhook(mode?: string, token?: string, challenge?: string) {
    if (
      mode === 'subscribe' &&
      token === this.config.get('whatsapp.verifyToken', { infer: true })
    ) {
      return challenge ?? '';
    }
    return null;
  }

  sendQueueConfirmationWhatsApp(
    phone: string,
    name: string,
    ticketNo: string,
    position: number,
  ): Promise<void> {
    return this.sendMessage(
      phone,
      `Hello ${name}! 👋\n\nYou have successfully joined the queue.\n\n🎫 *Ticket Number:* ${ticketNo}\n📍 *Position:* ${position}\n\nWe will notify you when it's almost your turn. Thank you for your patience!`,
    );
  }

  sendYouAreNextWhatsApp(
    phone: string,
    name: string,
    ticketNo: string,
  ): Promise<void> {
    return this.sendMessage(
      phone,
      `Hello ${name}! 🔔\n\nIt's almost your turn!\n\n🎫 *Ticket Number:* ${ticketNo}\n\nPlease proceed to the service desk now. Thank you!`,
    );
  }

  sendQueuePausedWhatsApp(phone: string, name: string): Promise<void> {
    return this.sendMessage(
      phone,
      `Hello ${name},\n\nWe wanted to let you know that the queue has been temporarily paused. ⏸️\n\nWe will resume shortly. Thank you for your patience!`,
    );
  }

  async handleWebhook(body: WhatsAppWebhookDto): Promise<void> {
    if (!this.isRecord(body) || body.object !== 'whatsapp_business_account') {
      return;
    }

    const entry = this.firstRecord(body.entry);
    const changes = entry ? this.firstRecord(entry.changes) : undefined;
    const value = changes?.value;
    const valueRecord = this.isRecord(value) ? value : undefined;
    const message = valueRecord
      ? this.firstRecord(valueRecord.messages)
      : undefined;
    if (!message || typeof message.from !== 'string') return;

    const text = this.isRecord(message.text) ? message.text.body : undefined;
    await this.processIncomingMessage(
      message.from,
      typeof text === 'string' ? text.trim().toLowerCase() : undefined,
    );
  }

  private async processIncomingMessage(
    from: string,
    text: string | undefined,
  ): Promise<void> {
    const session = this.sessions.get(from) ?? { step: 'select_org' as const };

    if (!text || ['hi', 'hello', 'hey', 'start', 'queue'].includes(text)) {
      await this.sendMessage(
        from,
        'Welcome to QueueEase! \nPlease reply with an Organization Code to join the queue',
      );
      this.sessions.set(from, { step: 'select_org' });
      return;
    }

    if (session.step === 'select_org') {
      let org: Awaited<ReturnType<TicketService['getOrgServices']>>;
      try {
        org = await this.ticketService.getOrgServices(text);
      } catch (error) {
        if (error instanceof NotFoundException) {
          await this.sendMessage(
            from,
            'Organization not found! Please, contact the organization for the right code.',
          );
          return;
        }
        throw error;
      }
      if (org.services.length === 0) {
        await this.sendMessage(
          from,
          'The organization has no services available at the moment.',
        );
        return;
      }
      const serviceList = org.services
        .map((service, index) => `${index + 1}. ${service.name}`)
        .join('\n');

      await this.sendMessage(
        from,
        `You selected *${org.name}*. \n *Location:* ${org.location}\n\nPlease select a service:\n\n${serviceList}. \n\nIf this is not the intended organization, reply *CANCEL* to cancel session`,
      );
      this.sessions.set(from, { step: 'select_service', orgId: org.id });
      return;
    }

    if (session.step === 'select_service') {
      if (text === 'cancel') {
        await this.sendMessage(
          from,
          'You have successfully cancelled this session. Reply *Hi* to start again.',
        );
        this.sessions.delete(from);
        return;
      }
      if (!session.orgId) {
        await this.expiredSession(from);
        return;
      }

      const services = await this.ticketService.getServicesForOrganization(
        session.orgId,
      );
      const index = Number.parseInt(text, 10) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= services.length) {
        await this.sendMessage(
          from,
          'Invalid selection. Please reply with a number from the list.',
        );
        return;
      }
      const service = services[index];
      if (!service) {
        await this.sendMessage(from, 'Invalid selection. Please try again.');
        return;
      }

      this.sessions.set(from, {
        ...session,
        step: 'enter_name',
        serviceId: service.id,
      });
      await this.sendMessage(
        from,
        `You selected *${service.name}*.\n\nPlease enter your full name:`,
      );
      return;
    }

    if (session.step === 'enter_name') {
      this.sessions.set(from, { ...session, step: 'confirm', name: text });
      await this.sendMessage(
        from,
        `Thank you, *${text}*!\n\nReply *YES* to confirm joining the queue or *NO* to cancel.`,
      );
      return;
    }

    if (session.step === 'confirm') {
      if (
        text === 'yes' &&
        session.orgId &&
        session.serviceId &&
        session.name
      ) {
        const ticket = await this.ticketService.createTicket({
          name: session.name,
          phone: from,
          orgId: session.orgId,
          serviceId: session.serviceId,
          source: 'whatsApp',
        });
        await this.sendMessage(
          from,
          `✅ You have successfully joined the queue!\n\n🎫 *Ticket Number:* ${ticket.ticketNo}\n📍 *Position:* ${ticket.peopleInLine + 1}\n\nWe will notify you when it's your turn. Thank you!`,
        );
      } else {
        await this.sendMessage(
          from,
          'Queue joining cancelled. Reply *Hi* to start again.',
        );
      }
      this.sessions.delete(from);
      return;
    }

    await this.sendMessage(from, 'Reply *Hi* to join a queue. 👋');
  }

  private async expiredSession(from: string): Promise<void> {
    await this.sendMessage(from, 'Session expired. Reply *Hi* to start again.');
    this.sessions.delete(from);
  }

  private async sendMessage(to: string, message: string): Promise<void> {
    const phoneNumberId = this.config.get('whatsapp.phoneNumberId', {
      infer: true,
    });
    await axios.post(
      `https://graph.facebook.com/v22.0/${phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: message },
      },
      {
        headers: {
          Authorization: `Bearer ${this.config.get('whatsapp.token', { infer: true })}`,
          'Content-Type': 'application/json',
        },
      },
    );
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  private firstRecord(value: unknown): Record<string, unknown> | undefined {
    if (!Array.isArray(value)) return undefined;
    const first = value[0];
    return this.isRecord(first) ? first : undefined;
  }
}
