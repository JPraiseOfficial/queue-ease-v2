import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import { TicketStatus } from '../src/common/enums/ticket-status.enum.js';
import { startOfUtcDay } from './factories/queue-record.factory.js';
import {
  cleanupTicketQueueTestData,
  createTicketQueueFixture,
  createTicketRecord,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@ticket-e2e.queueease.local';
const ORG_NAME_PREFIX = 'Ticket E2E Org ';

describe('Ticket (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;
  let fixture: TicketQueueFixture;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const nestApp = moduleRef.createNestApplication();
    configureApp(nestApp);
    app = nestApp as INestApplication<App>;
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    server = app.getHttpServer() as App;

    fixture = await createTicketQueueFixture(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
      avgTime: 5,
    });
  });

  beforeEach(async () => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ predictedWaitTime: 7, predictedPeopleInLine: 1 }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await prisma.ticket.deleteMany({
      where: { orgId: fixture.organization.id },
    });
    await prisma.queueRecord.deleteMany({
      where: { orgId: fixture.organization.id },
    });
    await prisma.liveQueueBooking.deleteMany({
      where: { orgId: fixture.organization.id },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await cleanupTicketQueueTestData(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
    await app.close();
  });

  async function accessToken(
    userId: string,
    role: string,
    serviceId: string | null,
  ) {
    return jwtService.signAsync({
      id: userId,
      role,
      orgId: fixture.organization.id,
      serviceId,
    });
  }

  it('lets a customer create a ticket that is visible in the live queue', async () => {
    const response = await request(server)
      .post('/api/ticket/create')
      .send({
        name: 'E2E Customer',
        phone: '08012345678',
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        source: 'web',
      })
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      status: TicketStatus.PENDING,
      source: 'web',
      ticketNo: 'PRI-001',
    });

    const queue = await request(server)
      .get(`/api/queue/status/${fixture.service.id}`)
      .set(
        'Authorization',
        `Bearer ${await accessToken(
          fixture.manager.id,
          fixture.manager.role,
          fixture.manager.serviceId,
        )}`,
      )
      .expect(200);

    expect(
      queue.body.data.pendingTickets.map((ticket: { id: string }) => ticket.id),
    ).toContain(response.body.data.id);
  });

  it('lets assigned Staff serve the earliest-issued pending ticket', async () => {
    const first = await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-001',
      createdAt: new Date('2026-02-03T09:00:00.000Z'),
    });
    await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-002',
      createdAt: new Date('2026-02-03T09:05:00.000Z'),
    });

    const response = await request(server)
      .post('/api/ticket/serve-next')
      .set(
        'Authorization',
        `Bearer ${await accessToken(
          fixture.staff.id,
          fixture.staff.role,
          fixture.staff.serviceId,
        )}`,
      )
      .send({})
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.data.id).toBe(first.id);

    await expect(
      prisma.ticket.findUnique({ where: { id: first.id } }),
    ).resolves.toMatchObject({
      status: TicketStatus.ONGOING,
      handledByUser: fixture.staff.id,
    });
  });

  it('lets the serving Staff user complete a ticket and updates the daily served count', async () => {
    const ticket = await createTicketRecord(prisma, {
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      ticketNo: 'PRI-001',
      status: TicketStatus.ONGOING,
      handledByUser: fixture.staff.id,
      handledAt: new Date(Date.now() - 10 * 60 * 1000),
    });
    const queueRecord = await prisma.queueRecord.create({
      data: {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        date: startOfUtcDay(new Date()),
        totalTicketsDisbursed: 1,
        noOfTicketsServed: 0,
        noOfnoShowTickets: 0,
      },
    });

    const response = await request(server)
      .post('/api/ticket/completed')
      .set(
        'Authorization',
        `Bearer ${await accessToken(
          fixture.staff.id,
          fixture.staff.role,
          fixture.staff.serviceId,
        )}`,
      )
      .send({ ticketId: ticket.id, status: TicketStatus.COMPLETED })
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe(TicketStatus.COMPLETED);

    await expect(
      prisma.ticket.findUnique({ where: { id: ticket.id } }),
    ).resolves.toMatchObject({ status: TicketStatus.COMPLETED });
    await expect(
      prisma.queueRecord.findUnique({ where: { id: queueRecord.id } }),
    ).resolves.toMatchObject({
      noOfTicketsServed: 1,
      noOfnoShowTickets: 0,
    });
  });
});
