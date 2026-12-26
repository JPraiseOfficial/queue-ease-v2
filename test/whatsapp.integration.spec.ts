import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import type { Job } from 'bullmq';
import { TicketStatus } from '../src/common/enums/ticket-status.enum.js';
import { InfraModule } from '../src/core/infrastructure/infra.module.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import { TicketService } from '../src/modules/ticket/ticket.service.js';
import { TicketModule } from '../src/modules/ticket/ticket.module.js';
import { WHATSAPP_JOB_NAMES } from '../src/modules/whatsapp/whatsapp.constants.js';
import { WhatsAppConsumer } from '../src/modules/whatsapp/whatsapp.consumer.js';
import { WhatsAppSessionService } from '../src/modules/whatsapp/whatsapp-session.service.js';
import { WhatsAppService } from '../src/modules/whatsapp/whatsapp.service.js';
import type {
  WhatsAppIncomingJobData,
  WhatsAppSession,
} from '../src/modules/whatsapp/whatsapp.types.js';
import { startOfUtcDay } from './factories/queue-record.factory.js';
import {
  cleanupTicketQueueTestData,
  createTicketQueueFixture,
  createTicketRecord,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@whatsapp-integration.queueease.local';
const ORG_NAME_PREFIX = 'WhatsApp Integration Org ';

describe('WhatsApp integration', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let ticketService: TicketService;
  let sessionService: WhatsAppSessionService;
  let consumer: WhatsAppConsumer;
  let sendMessage: ReturnType<typeof vi.fn>;
  let phone: string;

  beforeAll(async () => {
    sendMessage = vi.fn();

    moduleRef = await Test.createTestingModule({
      imports: [InfraModule, TicketModule],
      providers: [
        WhatsAppSessionService,
        { provide: WhatsAppService, useValue: { sendMessage } },
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService);
    ticketService = moduleRef.get(TicketService);
    sessionService = moduleRef.get(WhatsAppSessionService);
    consumer = new WhatsAppConsumer(
      { sendMessage } as unknown as WhatsAppService,
      sessionService,
      ticketService,
      prisma,
    );
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    sendMessage.mockResolvedValue(undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ predictedWaitTime: 5, predictedPeopleInLine: 0 }),
      }),
    );
    phone = `2348${String(Date.now()).slice(-10)}${Math.floor(
      Math.random() * 100,
    )
      .toString()
      .padStart(2, '0')}`;
  });

  afterEach(async () => {
    await sessionService.del(phone);
    await cleanupTicketQueueTestData(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function buildFixture(): Promise<TicketQueueFixture> {
    return createTicketQueueFixture(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
  }

  async function processMessage(text: string): Promise<string> {
    const messageId = `wamid-${randomUUID()}`;
    const job = {
      name: WHATSAPP_JOB_NAMES.INCOMING_MESSAGE,
      data: {
        from: phone,
        messageId,
        phoneNumberId: 'phone-number-id',
        text,
      },
    } as Job<WhatsAppIncomingJobData>;

    await consumer.process(job);
    return messageId;
  }

  it('advances a real conversation through Redis and creates a ticket', async () => {
    const fixture = await buildFixture();
    const sessionsAtSend: Array<WhatsAppSession | null> = [];
    sendMessage.mockImplementation(async (to: string) => {
      sessionsAtSend.push(await sessionService.get(to));
    });

    await processMessage('hi');
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'main_menu',
    });

    await processMessage('1');
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'select_org',
    });

    await processMessage(fixture.organization.orgCode);
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'select_service',
      orgId: fixture.organization.id,
    });

    await processMessage('1');
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'enter_name',
      serviceId: fixture.service.id,
    });

    await processMessage('Jane Doe');
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'confirm',
      name: 'Jane Doe',
    });

    const confirmationMessageId = await processMessage('yes');

    const ticket = await prisma.ticket.findFirst({
      where: {
        orgId: fixture.organization.id,
        phone,
        source: 'whatsApp',
      },
    });
    expect(ticket).toMatchObject({
      name: 'Jane Doe',
      serviceId: fixture.service.id,
      status: TicketStatus.PENDING,
    });

    const queueRecord = await prisma.queueRecord.findUnique({
      where: {
        orgId_serviceId_date: {
          orgId: fixture.organization.id,
          serviceId: fixture.service.id,
          date: startOfUtcDay(new Date()),
        },
      },
    });
    expect(queueRecord?.totalTicketsDisbursed).toBe(1);

    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'main_menu',
      lastMessageId: confirmationMessageId,
    });
    expect(sendMessage).toHaveBeenLastCalledWith(
      phone,
      expect.stringContaining(ticket!.ticketNo),
      'phone-number-id',
    );
    // The confirmation is only sent after the session has been persisted.
    expect(sessionsAtSend.at(-1)).toMatchObject({
      step: 'main_menu',
      lastMessageId: confirmationMessageId,
    });
  });

  it('reuses a ticket whose session write never happened and counts earlier waiting tickets', async () => {
    const fixture = await buildFixture();
    const earlier = new Date(Date.now() - 10 * 60_000);

    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-001',
      createdAt: earlier,
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-002',
      status: TicketStatus.ONGOING,
      handledByUser: fixture.staff.id,
      handledAt: earlier,
      createdAt: new Date(earlier.getTime() + 1_000),
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-003',
      createdAt: new Date(earlier.getTime() + 2_000),
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-004',
      status: TicketStatus.COMPLETED,
      completedAt: new Date(),
      createdAt: new Date(earlier.getTime() + 3_000),
    });

    // The ticket was created but the process crashed before the session write.
    const reused = await ticketService.createTicket({
      name: 'Jane Doe',
      phone,
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      source: 'whatsApp',
    });
    await sessionService.set(phone, {
      step: 'confirm',
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      name: 'Jane Doe',
    });

    const confirmationMessageId = await processMessage('yes');

    await expect(
      prisma.ticket.findMany({
        where: {
          orgId: fixture.organization.id,
          serviceId: fixture.service.id,
          phone,
          source: 'whatsApp',
        },
      }),
    ).resolves.toMatchObject([{ ticketNo: reused.ticketNo }]);

    expect(sendMessage).toHaveBeenCalledWith(
      phone,
      expect.stringMatching(
        new RegExp(
          `\\*Ticket Number:\\* ${reused.ticketNo}[\\s\\S]*\\*Position:\\* 4`,
        ),
      ),
      'phone-number-id',
    );
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'main_menu',
      lastMessageId: confirmationMessageId,
    });
  });

  it('lists today’s pending tickets for the WhatsApp phone and entered name', async () => {
    const fixture = await buildFixture();
    const now = Date.now();
    const targetCreatedAt = new Date(now - 3 * 60_000);

    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-001',
      name: 'Someone Else',
      phone: '2348000000001',
      createdAt: new Date(now - 5 * 60_000),
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-002',
      name: 'Ongoing Customer',
      phone: '2348000000002',
      status: TicketStatus.ONGOING,
      handledByUser: fixture.staff.id,
      handledAt: targetCreatedAt,
      createdAt: new Date(now - 4 * 60_000),
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-003',
      name: 'Jane Doe',
      phone,
      createdAt: targetCreatedAt,
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-004',
      name: 'Jane Doe',
      phone,
      status: TicketStatus.COMPLETED,
      completedAt: new Date(now - 1 * 60_000),
      createdAt: new Date(now - 2 * 60_000),
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-005',
      name: 'Jane Doe',
      phone,
      createdAt: new Date(now - 24 * 60 * 60_000),
    });

    await processMessage('hi');
    await processMessage('2');
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'enter_pending_name',
    });

    await processMessage('  jane doe  ');

    expect(sendMessage).toHaveBeenLastCalledWith(
      phone,
      expect.stringContaining('PRI-003'),
      'phone-number-id',
    );
    const reply = sendMessage.mock.calls.at(-1)?.[1] as string;
    expect(reply).toContain('PRI-003');
    expect(reply).toContain(fixture.organization.name);
    expect(reply).toContain(fixture.service.name);
    expect(reply).toContain('*Status:* pending');
    expect(reply).toContain('*People in line:* 1');
    expect(reply).toContain('*Estimated wait:* 5 mins');
    expect(reply).not.toContain('PRI-001');
    expect(reply).not.toContain('PRI-002');
    expect(reply).not.toContain('PRI-004');
    expect(reply).not.toContain('PRI-005');
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'main_menu',
    });
  });

  it('replies with an empty state when no pending tickets exist today', async () => {
    await processMessage('hi');
    await processMessage('2');
    await processMessage('Jane Doe');

    expect(sendMessage).toHaveBeenLastCalledWith(
      phone,
      expect.stringContaining('You have no pending tickets for today.'),
      'phone-number-id',
    );
    await expect(sessionService.get(phone)).resolves.toMatchObject({
      step: 'main_menu',
    });
  });
});
