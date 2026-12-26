import { Logger, NotFoundException } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../../core/bullmq/queue-names.constants.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { TicketStatus } from '../../common/enums/ticket-status.enum.js';
import { TicketService } from '../ticket/ticket.service.js';
import { WHATSAPP_TICKET_DEDUPE_WINDOW_MS } from './whatsapp.constants.js';
import { WhatsAppSessionService } from './whatsapp-session.service.js';
import type {
  WhatsAppIncomingJobData,
  WhatsAppSession,
  WhatsAppSessionStep,
} from './whatsapp.types.js';
import { WhatsAppService } from './whatsapp.service.js';

type TicketSummary = {
  ticketNo: string;
  peopleInLine: number;
};

type TicketSelection = {
  orgId: string;
  serviceId: string;
  name: string;
};

const GREETING_KEYWORDS = ['hi', 'hello', 'hey', 'start', 'queue'];
const MAIN_MENU_PROMPT = `Please, select a service:
1. Join a queue
2. Check pending tickets`;
const MAIN_MENU_REPLY = MAIN_MENU_PROMPT;
const PENDING_NAME_PROMPT = 'Please enter your full name:';

@Processor(QUEUE_NAMES.WHATSAPP)
export class WhatsAppConsumer extends WorkerHost {
  private readonly logger = new Logger(WhatsAppConsumer.name);

  constructor(
    private readonly whatsappService: WhatsAppService,
    private readonly sessionService: WhatsAppSessionService,
    private readonly ticketService: TicketService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<WhatsAppIncomingJobData>): Promise<void> {
    const { from, messageId, phoneNumberId } = job.data;
    const storedSession = await this.sessionService.get(from);
    const session: WhatsAppSession = storedSession ?? {
      step: 'main_menu',
    };

    if (session.lastMessageId === messageId) {
      this.logger.debug(
        `Skipping already handled WhatsApp message ${messageId}`,
      );
      return;
    }

    const { session: nextSession, reply } = await this.advance(
      session,
      job.data,
    );

    await this.sessionService.set(from, {
      ...nextSession,
      lastMessageId: messageId,
    });
    await this.whatsappService.sendMessage(from, reply, phoneNumberId);
  }

  private async advance(
    session: WhatsAppSession,
    data: WhatsAppIncomingJobData,
  ): Promise<{ session: WhatsAppSession; reply: string }> {
    const text = data.text;
    const normalized = text.trim().toLowerCase();

    if (!text || GREETING_KEYWORDS.includes(normalized)) {
      return this.mainMenuSessionReply();
    }

    const step = session.step === 'awaiting_org' ? 'main_menu' : session.step;

    if (step === 'main_menu') {
      return this.handleMainMenu(normalized);
    }

    if (step === 'enter_pending_name') {
      return this.handlePendingTickets(data, text.trim());
    }

    return this.handleJoinFlow(step, session, data, normalized);
  }

  private mainMenuSessionReply(): {
    session: WhatsAppSession;
    reply: string;
  } {
    return {
      session: { step: 'main_menu' },
      reply: MAIN_MENU_REPLY,
    };
  }

  private handleMainMenu(normalized: string): {
    session: WhatsAppSession;
    reply: string;
  } {
    if (normalized === '1') {
      return {
        session: { step: 'select_org' },
        reply: 'Please reply with an Organization Code to join the queue',
      };
    }

    if (normalized === '2') {
      return {
        session: { step: 'enter_pending_name' },
        reply: PENDING_NAME_PROMPT,
      };
    }

    return {
      session: { step: 'main_menu' },
      reply: `Invalid selection.\n\n${MAIN_MENU_PROMPT}`,
    };
  }

  private async handlePendingTickets(
    data: WhatsAppIncomingJobData,
    name: string,
  ): Promise<{ session: WhatsAppSession; reply: string }> {
    if (!name) {
      return {
        session: { step: 'enter_pending_name' },
        reply: PENDING_NAME_PROMPT,
      };
    }

    const tickets = await this.ticketService.getTodayPendingTickets({
      phone: data.from,
      name,
    });

    if (tickets.length === 0) {
      return {
        session: { step: 'main_menu' },
        reply: `You have no pending tickets for today.\n\n${MAIN_MENU_PROMPT}`,
      };
    }

    const list = tickets
      .map((ticket, index) =>
        [
          `${index + 1}. 🎫 *Ticket Number:* ${ticket.ticketNo}`,
          `🏢 *Organization:* ${ticket.organization}`,
          `🧾 *Service:* ${ticket.service}`,
          `📌 *Status:* ${ticket.status}`,
          `📍 *People in line:* ${ticket.peopleInLine}`,
          `⏱️ *Estimated wait:* ${ticket.estimatedWaitTime} mins`,
          `🕒 *Created:* ${new Date(ticket.createdAt).toISOString()}`,
        ].join('\n'),
      )
      .join('\n\n');

    return {
      session: { step: 'main_menu' },
      reply: `Here are your pending tickets for today:\n\n${list}\n\n${MAIN_MENU_PROMPT}`,
    };
  }

  private async handleJoinFlow(
    step: WhatsAppSessionStep,
    session: WhatsAppSession,
    data: WhatsAppIncomingJobData,
    normalized: string,
  ): Promise<{ session: WhatsAppSession; reply: string }> {
    const text = data.text;

    if (step === 'select_org') {
      let org: Awaited<ReturnType<TicketService['getOrgServices']>>;
      try {
        org = await this.ticketService.getOrgServices(text);
      } catch (error) {
        if (error instanceof NotFoundException) {
          return {
            session,
            reply:
              'Organization not found! Please, contact the organization for the right code.',
          };
        }
        throw error;
      }

      if (org.services.length === 0) {
        return {
          session,
          reply: 'The organization has no services available at the moment.',
        };
      }

      const serviceList = org.services
        .map((service, index) => `${index + 1}. ${service.name}`)
        .join('\n');

      return {
        session: { step: 'select_service', orgId: org.id },
        reply: `You selected *${org.name}*. \n *Location:* ${org.location}\n\nPlease select a service:\n\n${serviceList}. \n\nIf this is not the intended organization, reply *CANCEL* to cancel session`,
      };
    }

    if (step === 'select_service') {
      if (normalized === 'cancel') {
        return {
          session: { step: 'main_menu' },
          reply: `You have successfully cancelled this session.\n\n${MAIN_MENU_PROMPT}`,
        };
      }

      if (!session.orgId) {
        return this.mainMenuSessionReply();
      }

      const services = await this.ticketService.getServicesForOrganization(
        session.orgId,
      );
      const index = Number.parseInt(text, 10) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= services.length) {
        return {
          session,
          reply: 'Invalid selection. Please reply with a number from the list.',
        };
      }

      const service = services[index];
      if (!service) {
        return {
          session,
          reply: 'Invalid selection. Please try again.',
        };
      }

      return {
        session: {
          ...session,
          step: 'enter_name',
          serviceId: service.id,
        },
        reply: `You selected *${service.name}*.\n\nPlease enter your full name:`,
      };
    }

    if (step === 'enter_name') {
      return {
        session: { ...session, step: 'confirm', name: text },
        reply: `Thank you, *${text}*!\n\nReply *YES* to confirm joining the queue or *NO* to cancel.`,
      };
    }

    if (step === 'confirm') {
      if (
        normalized === 'yes' &&
        session.orgId &&
        session.serviceId &&
        session.name
      ) {
        const ticket = await this.createOrReuseTicket(data, {
          orgId: session.orgId,
          serviceId: session.serviceId,
          name: session.name,
        });

        return {
          session: { step: 'main_menu' },
          reply: `✅ You have successfully joined the queue!\n\n🎫 *Ticket Number:* ${ticket.ticketNo}\n📍 *Position:* ${ticket.peopleInLine + 1}\n\nWe will notify you when it's your turn. Thank you!\n\n${MAIN_MENU_PROMPT}`,
        };
      }

      return {
        session: { step: 'main_menu' },
        reply: `Queue joining cancelled.\n\n${MAIN_MENU_PROMPT}`,
      };
    }

    return this.mainMenuSessionReply();
  }

  private async createOrReuseTicket(
    data: WhatsAppIncomingJobData,
    selection: TicketSelection,
  ): Promise<TicketSummary> {
    const existing = await this.findRecentTicket(data.from, selection);
    if (existing) {
      this.logger.warn(
        `Reusing ticket ${existing.ticketNo} for retried WhatsApp message ${data.messageId}`,
      );
      return existing;
    }

    const ticket = await this.ticketService.createTicket({
      name: selection.name,
      phone: data.from,
      orgId: selection.orgId,
      serviceId: selection.serviceId,
      source: 'whatsApp',
    });

    return {
      ticketNo: ticket.ticketNo,
      peopleInLine: ticket.peopleInLine,
    };
  }

  // Best-effort idempotency inside the WhatsApp module: tickets do not store
  // the wamid, so a retry that raced the session write is matched by the
  // conversation details within a short window.
  private async findRecentTicket(
    from: string,
    selection: TicketSelection,
  ): Promise<TicketSummary | undefined> {
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        phone: from,
        orgId: selection.orgId,
        serviceId: selection.serviceId,
        name: selection.name,
        source: 'whatsApp',
        createdAt: {
          gte: new Date(Date.now() - WHATSAPP_TICKET_DEDUPE_WINDOW_MS),
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!ticket) return undefined;

    // Count the tickets that were still waiting when the reused ticket was
    // created. Unlike the live queue record, this ignores anyone who joined
    // after the ticket and excludes tickets that have since been served.
    const peopleInLine = await this.prisma.ticket.count({
      where: {
        orgId: selection.orgId,
        serviceId: selection.serviceId,
        status: { in: [TicketStatus.PENDING, TicketStatus.ONGOING] },
        createdAt: { lt: ticket.createdAt },
      },
    });

    return { ticketNo: ticket.ticketNo, peopleInLine };
  }
}
