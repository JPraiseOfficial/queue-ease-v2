import { NotFoundException } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  createPrismaMock,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import type { PrismaService } from '../../core/prisma/prisma.service.js';
import type { TicketService } from '../ticket/ticket.service.js';
import { WHATSAPP_JOB_NAMES } from './whatsapp.constants.js';
import { WhatsAppConsumer } from './whatsapp.consumer.js';
import type { WhatsAppSessionService } from './whatsapp-session.service.js';
import type {
  WhatsAppIncomingJobData,
  WhatsAppSessionStep,
} from './whatsapp.types.js';
import type { WhatsAppService } from './whatsapp.service.js';

const FROM = '2348012345678';
const MESSAGE_ID = 'wamid-1';
const PHONE_NUMBER_ID = 'phone-number-id';

describe('WhatsAppConsumer', () => {
  let consumer: WhatsAppConsumer;
  let prisma: PrismaMock;
  const whatsappService = { sendMessage: vi.fn() };
  const sessionService = {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  };
  const ticketService = {
    getOrgServices: vi.fn(),
    getServicesForOrganization: vi.fn(),
    createTicket: vi.fn(),
  };

  function createJob(
    data: Partial<WhatsAppIncomingJobData> = {},
  ): Job<WhatsAppIncomingJobData> {
    return {
      name: WHATSAPP_JOB_NAMES.INCOMING_MESSAGE,
      data: {
        from: FROM,
        messageId: MESSAGE_ID,
        phoneNumberId: PHONE_NUMBER_ID,
        text: 'hi',
        ...data,
      },
    } as Job<WhatsAppIncomingJobData>;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    prisma = createPrismaMock();
    whatsappService.sendMessage.mockResolvedValue(undefined);
    sessionService.set.mockResolvedValue(undefined);
    sessionService.get.mockResolvedValue(null);
    consumer = new WhatsAppConsumer(
      whatsappService as unknown as WhatsAppService,
      sessionService as unknown as WhatsAppSessionService,
      ticketService as unknown as TicketService,
      prisma as unknown as PrismaService,
    );
  });

  it('returns early when the session already handled the message', async () => {
    sessionService.get.mockResolvedValue({
      step: 'awaiting_org',
      lastMessageId: MESSAGE_ID,
    });

    await consumer.process(createJob({ text: 'ACME' }));

    expect(ticketService.getOrgServices).not.toHaveBeenCalled();
    expect(ticketService.createTicket).not.toHaveBeenCalled();
    expect(sessionService.set).not.toHaveBeenCalled();
    expect(whatsappService.sendMessage).not.toHaveBeenCalled();
  });

  it('starts a conversation with the default session and writes before sending', async () => {
    await consumer.process(createJob({ text: 'hi' }));

    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'select_org',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'Welcome to QueueEase! \nPlease reply with an Organization Code to join the queue',
      PHONE_NUMBER_ID,
    );
    expect(sessionService.set.mock.invocationCallOrder[0]).toBeLessThan(
      whatsappService.sendMessage.mock.invocationCallOrder[0],
    );
  });

  it('advances an awaiting_org session when an organization code is sent', async () => {
    ticketService.getOrgServices.mockResolvedValue({
      id: 'org-1',
      name: 'Acme Health',
      orgCode: 'ACME',
      location: 'Lagos',
      services: [
        { id: 'service-1', name: 'General' },
        { id: 'service-2', name: 'Billing' },
      ],
    });

    await consumer.process(createJob({ text: 'ACME' }));

    expect(ticketService.getOrgServices).toHaveBeenCalledWith('ACME');
    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'select_service',
      orgId: 'org-1',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'You selected *Acme Health*. \n *Location:* Lagos\n\nPlease select a service:\n\n1. General\n2. Billing. \n\nIf this is not the intended organization, reply *CANCEL* to cancel session',
      PHONE_NUMBER_ID,
    );
  });

  it('keeps the session and reports an unknown organization', async () => {
    ticketService.getOrgServices.mockRejectedValue(new NotFoundException());

    await consumer.process(createJob({ text: 'UNKNOWN' }));

    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'awaiting_org',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'Organization not found! Please, contact the organization for the right code.',
      PHONE_NUMBER_ID,
    );
  });

  it('cancels a service selection without querying services', async () => {
    sessionService.get.mockResolvedValue({
      step: 'select_service',
      orgId: 'org-1',
    });

    await consumer.process(createJob({ text: 'CANCEL' }));

    expect(ticketService.getServicesForOrganization).not.toHaveBeenCalled();
    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'awaiting_org',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'You have successfully cancelled this session. Reply *Hi* to start again.',
      PHONE_NUMBER_ID,
    );
  });

  it('stores the entered name and advances to confirmation', async () => {
    sessionService.get.mockResolvedValue({
      step: 'enter_name',
      orgId: 'org-1',
      serviceId: 'service-1',
    });

    await consumer.process(createJob({ text: 'Jane Doe' }));

    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'confirm',
      orgId: 'org-1',
      serviceId: 'service-1',
      name: 'Jane Doe',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'Thank you, *Jane Doe*!\n\nReply *YES* to confirm joining the queue or *NO* to cancel.',
      PHONE_NUMBER_ID,
    );
  });

  it('creates a ticket before writing the session and sending the reply', async () => {
    sessionService.get.mockResolvedValue({
      step: 'confirm',
      orgId: 'org-1',
      serviceId: 'service-1',
      name: 'Jane Doe',
    });
    prisma.ticket.findFirst.mockResolvedValue(null);
    ticketService.createTicket.mockResolvedValue({
      ticketNo: 'GEN-001',
      peopleInLine: 2,
    });

    await consumer.process(createJob({ text: 'YES' }));

    expect(ticketService.createTicket).toHaveBeenCalledWith({
      name: 'Jane Doe',
      phone: FROM,
      orgId: 'org-1',
      serviceId: 'service-1',
      source: 'whatsApp',
    });
    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'awaiting_org',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      "✅ You have successfully joined the queue!\n\n🎫 *Ticket Number:* GEN-001\n📍 *Position:* 3\n\nWe will notify you when it's your turn. Thank you!",
      PHONE_NUMBER_ID,
    );
    expect(ticketService.createTicket.mock.invocationCallOrder[0]).toBeLessThan(
      sessionService.set.mock.invocationCallOrder[0],
    );
    expect(sessionService.set.mock.invocationCallOrder[0]).toBeLessThan(
      whatsappService.sendMessage.mock.invocationCallOrder[0],
    );
  });

  it('reuses an existing ticket when the session write did not complete', async () => {
    sessionService.get.mockResolvedValue({
      step: 'confirm',
      orgId: 'org-1',
      serviceId: 'service-1',
      name: 'Jane Doe',
    });
    prisma.ticket.findFirst.mockResolvedValue({
      ticketNo: 'GEN-009',
      createdAt: new Date('2026-01-01T09:00:00.000Z'),
    });
    prisma.ticket.count.mockResolvedValue(3);
    prisma.queueRecord.findUnique.mockResolvedValue({
      totalTicketsDisbursed: 5,
      noOfTicketsServed: 1,
      noOfnoShowTickets: 0,
    });

    await consumer.process(createJob({ text: 'yes' }));

    expect(ticketService.createTicket).not.toHaveBeenCalled();
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      "✅ You have successfully joined the queue!\n\n🎫 *Ticket Number:* GEN-009\n📍 *Position:* 4\n\nWe will notify you when it's your turn. Thank you!",
      PHONE_NUMBER_ID,
    );
  });

  it('cancels a confirmation without creating a ticket', async () => {
    sessionService.get.mockResolvedValue({
      step: 'confirm',
      orgId: 'org-1',
      serviceId: 'service-1',
      name: 'Jane Doe',
    });

    await consumer.process(createJob({ text: 'no' }));

    expect(ticketService.createTicket).not.toHaveBeenCalled();
    expect(sessionService.set).toHaveBeenCalledWith(FROM, {
      step: 'awaiting_org',
      lastMessageId: MESSAGE_ID,
    });
    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'Queue joining cancelled. Reply *Hi* to start again.',
      PHONE_NUMBER_ID,
    );
  });

  it('rethrows unexpected lookup failures so the job can retry', async () => {
    const failure = new Error('database unavailable');
    ticketService.getOrgServices.mockRejectedValue(failure);

    await expect(consumer.process(createJob({ text: 'ACME' }))).rejects.toBe(
      failure,
    );
    expect(sessionService.set).not.toHaveBeenCalled();
    expect(whatsappService.sendMessage).not.toHaveBeenCalled();
  });

  it('falls back for an unrecognized step', async () => {
    sessionService.get.mockResolvedValue({
      step: 'unexpected' as WhatsAppSessionStep,
    });

    await consumer.process(createJob({ text: 'something' }));

    expect(whatsappService.sendMessage).toHaveBeenCalledWith(
      FROM,
      'Reply *Hi* to join a queue. 👋',
      PHONE_NUMBER_ID,
    );
  });
});
