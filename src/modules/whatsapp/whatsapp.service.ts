import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { Queue } from 'bullmq';
import { QUEUE_NAMES } from '../../core/bullmq/queue-names.constants.js';
import type { EnvConfig } from '../../core/config/configuration.js';
import {
  WHATSAPP_JOB_NAMES,
  WHATSAPP_JOB_OPTIONS,
  whatsappJobId,
} from './whatsapp.constants.js';
import type { WhatsAppIncomingJobData } from './whatsapp.types.js';

@Injectable()
export class WhatsAppService {
  constructor(
    private readonly config: ConfigService<EnvConfig, true>,
    @InjectQueue(QUEUE_NAMES.WHATSAPP)
    private readonly whatsappQueue: Queue<WhatsAppIncomingJobData>,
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

  async handleWebhook(body: unknown): Promise<string> {
    const payload = this.parseIncomingMessage(body);
    if (!payload) return 'OK';

    await this.whatsappQueue.add(WHATSAPP_JOB_NAMES.INCOMING_MESSAGE, payload, {
      ...WHATSAPP_JOB_OPTIONS,
      jobId: whatsappJobId(payload.messageId),
    });

    return 'OK';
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

  async sendMessage(
    to: string,
    message: string,
    phoneNumberId?: string,
  ): Promise<void> {
    const senderId =
      phoneNumberId ??
      this.config.get('whatsapp.phoneNumberId', { infer: true });
    await axios.post(
      `https://graph.facebook.com/v22.0/${senderId}/messages`,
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

  private parseIncomingMessage(
    body: unknown,
  ): WhatsAppIncomingJobData | undefined {
    if (!this.isRecord(body) || body.object !== 'whatsapp_business_account') {
      return undefined;
    }

    const entry = this.firstRecord(body.entry);
    if (!entry) return undefined;

    const change = this.firstRecord(entry.changes);
    if (!change || change.field !== 'messages') return undefined;

    const value = this.isRecord(change.value) ? change.value : undefined;
    if (!value) return undefined;

    const message = this.firstRecord(value.messages);
    if (!message) return undefined;

    const from = message.from;
    const messageId = message.id;
    const text = this.isRecord(message.text) ? message.text.body : undefined;
    const metadata = this.isRecord(value.metadata) ? value.metadata : undefined;
    const phoneNumberId = metadata?.phone_number_id;

    if (
      typeof from !== 'string' ||
      typeof messageId !== 'string' ||
      typeof text !== 'string' ||
      typeof phoneNumberId !== 'string'
    ) {
      return undefined;
    }

    const contact = this.firstRecord(value.contacts);
    const profile =
      contact && this.isRecord(contact.profile) ? contact.profile : undefined;
    const profileName =
      profile && typeof profile.name === 'string' ? profile.name : undefined;

    return {
      from,
      messageId,
      phoneNumberId,
      text: text.trim(),
      ...(profileName !== undefined ? { profileName } : {}),
    };
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private firstRecord(value: unknown): Record<string, unknown> | undefined {
    if (!Array.isArray(value)) return undefined;
    const first = value[0];
    return this.isRecord(first) ? first : undefined;
  }
}
