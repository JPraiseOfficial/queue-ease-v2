import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { User } from '../generated/prisma/client.js';
import { configureApp } from '../src/bootstrap.js';
import { GlobalProvidersModule } from '../src/core/global-providers.module.js';
import { InfraModule } from '../src/core/infrastructure/infra.module.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import { AuthModule } from '../src/modules/auth/auth.module.js';
import { QueueModule } from '../src/modules/queue/queue.module.js';
import { TicketStatus } from '../src/common/enums/ticket-status.enum.js';
import { startOfUtcDay } from './factories/queue-record.factory.js';
import {
  cleanupTicketQueueTestData,
  createTicketQueueFixture,
  createTicketRecord,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@queue-integration.queueease.local';
const ORG_NAME_PREFIX = 'Queue Integration Org ';

describe('Queue integration', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [InfraModule, AuthModule, QueueModule, GlobalProvidersModule],
    }).compile();

    const nestApp = moduleRef.createNestApplication();
    configureApp(nestApp);
    app = nestApp as INestApplication<App>;
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    server = app.getHttpServer() as App;
  });

  afterEach(async () => {
    await cleanupTicketQueueTestData(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  function buildFixture(): Promise<TicketQueueFixture> {
    return createTicketQueueFixture(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
  }

  function accessToken(user: User): Promise<string> {
    return jwtService.signAsync({
      id: user.id,
      role: user.role,
      orgId: user.orgId,
      serviceId: user.serviceId,
    });
  }

  async function createQueueRecord(
    fixture: TicketQueueFixture,
    data: {
      totalTicketsDisbursed: number;
      noOfTicketsServed?: number;
      noOfnoShowTickets?: number;
    },
  ) {
    return prisma.queueRecord.create({
      data: {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        date: startOfUtcDay(new Date()),
        totalTicketsDisbursed: data.totalTicketsDisbursed,
        noOfTicketsServed: data.noOfTicketsServed ?? 0,
        noOfnoShowTickets: data.noOfnoShowTickets ?? 0,
      },
    });
  }

  describe('overall status route', () => {
    it('rejects a request without an access token', async () => {
      await request(server).get('/api/queue/overall-status').expect(401);
    });

    it('rejects a Staff user', async () => {
      const fixture = await buildFixture();

      await request(server)
        .get('/api/queue/overall-status')
        .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
        .expect(403);
    });

    it('returns aggregates based only on the authenticated Manager organization records', async () => {
      const first = await buildFixture();
      const second = await buildFixture();
      await createQueueRecord(first, {
        totalTicketsDisbursed: 10,
        noOfTicketsServed: 2,
        noOfnoShowTickets: 1,
      });
      await createQueueRecord(second, {
        totalTicketsDisbursed: 50,
        noOfTicketsServed: 20,
        noOfnoShowTickets: 5,
      });

      const response = await request(server)
        .get('/api/queue/overall-status')
        .set('Authorization', `Bearer ${await accessToken(first.manager)}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.stats).toEqual({
        activeQueue: 1,
        completedToday: 2,
        waitingCustomers: 7,
      });
      expect(response.body.data.queueSnapshot).toEqual([
        {
          serviceName: first.service.name,
          waitingCount: 7,
          completedCount: 3,
          status: 'active',
        },
      ]);
    });

    it('returns aggregates based only on the authenticated Admin organization records', async () => {
      const first = await buildFixture();
      const second = await buildFixture();
      await createQueueRecord(first, {
        totalTicketsDisbursed: 8,
        noOfTicketsServed: 3,
        noOfnoShowTickets: 1,
      });
      await createQueueRecord(second, {
        totalTicketsDisbursed: 90,
        noOfTicketsServed: 80,
        noOfnoShowTickets: 5,
      });

      const response = await request(server)
        .get('/api/queue/overall-status')
        .set('Authorization', `Bearer ${await accessToken(first.admin)}`)
        .expect(200);

      expect(response.body.data.stats).toEqual({
        activeQueue: 1,
        completedToday: 3,
        waitingCustomers: 4,
      });
      expect(response.body.data.queueSnapshot).toHaveLength(1);
      expect(response.body.data.queueSnapshot[0].serviceName).toBe(
        first.service.name,
      );
    });
  });

  describe('per-service status route', () => {
    it('rejects a request without an access token', async () => {
      const fixture = await buildFixture();

      await request(server)
        .get(`/api/queue/status/${fixture.service.id}`)
        .expect(401);
    });

    it('rejects a Staff user', async () => {
      const fixture = await buildFixture();

      await request(server)
        .get(`/api/queue/status/${fixture.service.id}`)
        .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
        .expect(403);
    });

    it('rejects a malformed service ID before a successful response', async () => {
      const fixture = await buildFixture();

      await request(server)
        .get('/api/queue/status/not-a-uuid')
        .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
        .expect(400);
    });

    it('returns a response matching the persisted queue and ticket records for the caller organization', async () => {
      const fixture = await buildFixture();
      await createQueueRecord(fixture, {
        totalTicketsDisbursed: 5,
        noOfTicketsServed: 1,
        noOfnoShowTickets: 0,
      });
      const pending = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-005',
        createdAt: new Date('2026-02-03T09:10:00.000Z'),
      });
      const ongoing = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-004',
        status: TicketStatus.ONGOING,
        handledByUser: fixture.staff.id,
        handledAt: new Date('2026-02-03T09:05:00.000Z'),
      });
      const completed = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-003',
        status: TicketStatus.COMPLETED,
        waitTime: 4,
        completedAt: new Date('2026-02-03T09:00:00.000Z'),
      });

      const response = await request(server)
        .get(`/api/queue/status/${fixture.service.id}`)
        .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.queueMetrics).toMatchObject({
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        totalTicketsDisbursed: 5,
        noOfTicketsServed: 1,
        noOfnoShowTickets: 0,
        totalInQueue: 4,
        peopleWaiting: 3,
        avgWaitTimeInMins: 4,
      });
      expect(
        response.body.data.pendingTickets.map(
          (ticket: { id: string }) => ticket.id,
        ),
      ).toEqual([pending.id]);
      expect(
        response.body.data.ongoingTicket.map(
          (ticket: { id: string }) => ticket.id,
        ),
      ).toEqual([ongoing.id]);
      expect(
        response.body.data.completedTickets.map(
          (ticket: { id: string }) => ticket.id,
        ),
      ).toEqual([completed.id]);
    });

    it('returns the documented scope-safe error for another organization service', async () => {
      const first = await buildFixture();
      const second = await buildFixture();
      await createQueueRecord(second, {
        totalTicketsDisbursed: 12,
        noOfTicketsServed: 4,
      });

      const response = await request(server)
        .get(`/api/queue/status/${second.service.id}`)
        .set('Authorization', `Bearer ${await accessToken(first.manager)}`)
        .expect(404);

      expect(JSON.stringify(response.body)).not.toContain(second.service.id);
      await expect(
        prisma.ticket.findMany({
          where: { orgId: second.organization.id },
        }),
      ).resolves.toEqual([]);
    });

    it('returns zero metrics and empty collections when no queue exists today', async () => {
      const fixture = await buildFixture();

      const response = await request(server)
        .get(`/api/queue/status/${fixture.service.id}`)
        .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
        .expect(200);

      expect(response.body.data.queueMetrics).toMatchObject({
        totalTicketsDisbursed: 0,
        noOfTicketsServed: 0,
        noOfnoShowTickets: 0,
        totalInQueue: 0,
        peopleWaiting: 0,
        avgWaitTimeInMins: 0,
      });
      expect(response.body.data.pendingTickets).toEqual([]);
      expect(response.body.data.ongoingTicket).toEqual([]);
      expect(response.body.data.completedTickets).toEqual([]);
    });
  });
});
