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
import { TicketModule } from '../src/modules/ticket/ticket.module.js';
import { TicketStatus } from '../src/common/enums/ticket-status.enum.js';
import { startOfUtcDay } from './factories/queue-record.factory.js';
import {
  cleanupTicketQueueTestData,
  createOrganizationOnly,
  createTicketQueueFixture,
  createTicketRecord,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@ticket-integration.queueease.local';
const ORG_NAME_PREFIX = 'Ticket Integration Org ';

describe('Ticket integration', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [InfraModule, AuthModule, TicketModule, GlobalProvidersModule],
    }).compile();

    const nestApp = moduleRef.createNestApplication();
    configureApp(nestApp);
    app = nestApp as INestApplication<App>;
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    server = app.getHttpServer() as App;
  });

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ predictedWaitTime: 8, predictedPeopleInLine: 1 }),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(async () => {
    await cleanupTicketQueueTestData(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  function buildFixture(
    options: {
      availability?: 'weekdays' | 'always_open';
      avgTime?: number;
      withSecondService?: boolean;
    } = {},
  ): Promise<TicketQueueFixture> {
    return createTicketQueueFixture(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
      ...options,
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

  function ticketPayload(
    fixture: TicketQueueFixture,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      name: 'Integration Customer',
      phone: '08012345678',
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      source: 'web',
      ...overrides,
    };
  }

  describe('organisation service lookup route', () => {
    it('returns persisted organization and service data for a valid organization code', async () => {
      const fixture = await buildFixture();

      const response = await request(server)
        .post(`/api/ticket/${fixture.organization.orgCode}`)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        id: fixture.organization.id,
        name: fixture.organization.name,
        orgCode: fixture.organization.orgCode,
        location: fixture.organization.location,
      });
      expect(response.body.data.services).toContainEqual({
        id: fixture.service.id,
        name: fixture.service.name,
      });

      const persisted = await prisma.organization.findUnique({
        where: { id: fixture.organization.id },
        include: { services: true },
      });
      expect(persisted?.services.map((service) => service.id)).toContain(
        fixture.service.id,
      );
    });

    it('returns the documented not-found response for an unknown organization code', async () => {
      await request(server).post('/api/ticket/NOPE999').expect(404);
    });

    it('returns the documented empty-services error response for an organization without services', async () => {
      const organization = await createOrganizationOnly(prisma, {
        namePrefix: ORG_NAME_PREFIX,
        emailDomain: TEST_DOMAIN,
      });

      const response = await request(server)
        .post(`/api/ticket/${organization.orgCode}`)
        .expect(404);

      expect(response.body.message).toBe(
        "Organization doesn't have any service",
      );
    });

    it('rejects an overlong organization code before producing a successful response', async () => {
      await request(server)
        .post(`/api/ticket/${'A'.repeat(9)}`)
        .expect(400);
    });
  });

  describe('create ticket route', () => {
    it('creates a ticket and a matching daily queue record for valid request data', async () => {
      const fixture = await buildFixture();

      const response = await request(server)
        .post('/api/ticket/create')
        .send(ticketPayload(fixture))
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        status: TicketStatus.PENDING,
        source: 'web',
        ticketNo: 'PRI-001',
        estimatedWaitTIme: 8,
      });

      const ticket = await prisma.ticket.findUnique({
        where: { id: response.body.data.id as string },
      });
      expect(ticket).toMatchObject({
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        status: TicketStatus.PENDING,
        source: 'web',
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
      expect(queueRecord).toMatchObject({
        totalTicketsDisbursed: 1,
        noOfTicketsServed: 0,
        noOfnoShowTickets: 0,
      });
    });

    it('persists the documented default source when the source is omitted', async () => {
      const fixture = await buildFixture();
      const { source: _source, ...payload } = ticketPayload(fixture);

      const response = await request(server)
        .post('/api/ticket/create')
        .send(payload)
        .expect(201);

      expect(response.body.data.source).toBe('web');
      await expect(
        prisma.ticket.findUnique({
          where: { id: response.body.data.id as string },
        }),
      ).resolves.toMatchObject({ source: 'web' });
    });

    it('rejects malformed organization or service IDs and leaves the database unchanged', async () => {
      const fixture = await buildFixture();

      await request(server)
        .post('/api/ticket/create')
        .send(
          ticketPayload(fixture, {
            orgId: 'not-a-uuid',
            serviceId: 'also-not-a-uuid',
          }),
        )
        .expect(400);

      await expect(
        prisma.ticket.count({ where: { orgId: fixture.organization.id } }),
      ).resolves.toBe(0);
      await expect(
        prisma.queueRecord.findUnique({
          where: {
            orgId_serviceId_date: {
              orgId: fixture.organization.id,
              serviceId: fixture.service.id,
              date: startOfUtcDay(new Date()),
            },
          },
        }),
      ).resolves.toBeNull();
    });

    it('rejects an unsupported source and leaves the database unchanged', async () => {
      const fixture = await buildFixture();

      await request(server)
        .post('/api/ticket/create')
        .send(ticketPayload(fixture, { source: 'email' }))
        .expect(400);

      await expect(
        prisma.ticket.count({ where: { orgId: fixture.organization.id } }),
      ).resolves.toBe(0);
    });

    it('rejects a valid service ID paired with the wrong organization ID', async () => {
      const first = await buildFixture();
      const second = await buildFixture();

      await request(server)
        .post('/api/ticket/create')
        .send(
          ticketPayload(first, {
            orgId: first.organization.id,
            serviceId: second.service.id,
          }),
        )
        .expect(404);

      await expect(
        prisma.ticket.count({ where: { orgId: first.organization.id } }),
      ).resolves.toBe(0);
      await expect(
        prisma.ticket.count({ where: { orgId: second.organization.id } }),
      ).resolves.toBe(0);
      await expect(
        prisma.queueRecord.findMany({
          where: {
            orgId: { in: [first.organization.id, second.organization.id] },
          },
        }),
      ).resolves.toEqual([]);
    });

    it('falls back to the service average time when prediction is unavailable', async () => {
      const fixture = await buildFixture({ avgTime: 5 });
      fetchMock.mockRejectedValueOnce(new Error('prediction offline'));
      await prisma.queueRecord.create({
        data: {
          orgId: fixture.organization.id,
          serviceId: fixture.service.id,
          date: startOfUtcDay(new Date()),
          totalTicketsDisbursed: 3,
          noOfTicketsServed: 1,
          noOfnoShowTickets: 0,
        },
      });

      const response = await request(server)
        .post('/api/ticket/create')
        .send(ticketPayload(fixture))
        .expect(201);

      expect(response.body.data.peopleInLine).toBe(2);
      expect(response.body.data.estimatedWaitTIme).toBe(10);

      const queueRecord = await prisma.queueRecord.findUnique({
        where: {
          orgId_serviceId_date: {
            orgId: fixture.organization.id,
            serviceId: fixture.service.id,
            date: startOfUtcDay(new Date()),
          },
        },
      });
      expect(queueRecord?.totalTicketsDisbursed).toBe(4);
      await expect(
        prisma.ticket.findUnique({
          where: { id: response.body.data.id as string },
        }),
      ).resolves.not.toBeNull();
    });
  });

  describe('pending ticket lookup route', () => {
    it('returns matching pending tickets with queue position and estimated wait', async () => {
      const fixture = await buildFixture({
        avgTime: 5,
        withSecondService: true,
      });
      const base = startOfUtcDay(new Date());
      const targetCreatedAt = new Date(base.getTime() + 3 * 60 * 60_000);
      const previousDay = new Date(base.getTime() - 24 * 60 * 60_000);

      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-001',
        name: 'Other Customer',
        phone: '08000000001',
        createdAt: new Date(base.getTime() + 1 * 60 * 60_000),
      });
      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-002',
        name: 'Another Customer',
        phone: '08000000002',
        createdAt: new Date(base.getTime() + 2 * 60 * 60_000),
      });
      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-003',
        name: 'Ongoing Customer',
        phone: '08000000003',
        status: TicketStatus.ONGOING,
        handledByUser: fixture.staff.id,
        handledAt: targetCreatedAt,
        createdAt: new Date(base.getTime() + 30 * 60_000),
      });
      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.secondService!.id,
        ticketNo: 'SEC-001',
        name: 'Second Service Customer',
        phone: '08000000004',
        createdAt: new Date(base.getTime() + 30 * 60_000),
      });
      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-004',
        name: 'Jane Doe',
        phone: '08012345678',
        createdAt: targetCreatedAt,
      });
      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-005',
        name: 'Jane Doe',
        phone: '08012345678',
        status: TicketStatus.COMPLETED,
        completedAt: new Date(base.getTime() + 4 * 60 * 60_000),
        createdAt: new Date(base.getTime() + 4 * 60 * 60_000),
      });
      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-006',
        name: 'Jane Doe',
        phone: '08012345678',
        createdAt: new Date(previousDay.getTime() + 2 * 60 * 60_000),
      });

      const response = await request(server)
        .post('/api/ticket/pending')
        .send({ phone: '08012345678', name: ' jane doe ' })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual([
        {
          organization: fixture.organization.name,
          service: fixture.service.name,
          ticketNo: 'PRI-004',
          status: TicketStatus.PENDING,
          createdAt: targetCreatedAt.toISOString(),
          peopleInLine: 2,
          estimatedWaitTime: 10,
        },
      ]);
    });

    it('returns an empty list for unmatched or non-pending customers', async () => {
      const fixture = await buildFixture();

      await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-001',
        name: 'Completed Customer',
        phone: '08012345678',
        status: TicketStatus.COMPLETED,
        completedAt: new Date(),
      });

      const response = await request(server)
        .post('/api/ticket/pending')
        .send({ phone: '08012345678', name: 'Completed Customer' })
        .expect(200);

      expect(response.body).toEqual({ success: true, data: [] });
    });

    it('rejects missing phone or name with 400', async () => {
      await request(server)
        .post('/api/ticket/pending')
        .send({ phone: '08012345678' })
        .expect(400);
      await request(server)
        .post('/api/ticket/pending')
        .send({ name: 'Jane Doe' })
        .expect(400);
    });
  });

  describe('serve-next route', () => {
    it('rejects a request without an access token and modifies no ticket', async () => {
      const fixture = await buildFixture();
      const ticket = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-001',
      });

      await request(server).post('/api/ticket/serve-next').send({}).expect(401);

      await expect(
        prisma.ticket.findUnique({ where: { id: ticket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.PENDING });
    });

    it('rejects an invalid access token and modifies no ticket', async () => {
      const fixture = await buildFixture();
      const ticket = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-001',
      });

      await request(server)
        .post('/api/ticket/serve-next')
        .set('Authorization', 'Bearer not-a-valid-token')
        .send({})
        .expect(401);

      await expect(
        prisma.ticket.findUnique({ where: { id: ticket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.PENDING });
    });

    it('rejects Manager and Admin users because serving is Staff-only', async () => {
      const fixture = await buildFixture();
      const ticket = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.service.id,
        ticketNo: 'PRI-001',
      });

      for (const user of [fixture.manager, fixture.admin]) {
        await request(server)
          .post('/api/ticket/serve-next')
          .set('Authorization', `Bearer ${await accessToken(user)}`)
          .send({})
          .expect(403);
      }

      await expect(
        prisma.ticket.findUnique({ where: { id: ticket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.PENDING });
    });

    it('returns the selected ticket for an authorized Staff user and persists the ongoing assignment', async () => {
      const fixture = await buildFixture();
      const issuedFirst = await createTicketRecord(prisma, {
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
        .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
        .send({})
        .expect(201);

      expect(response.body.data.id).toBe(issuedFirst.id);

      const persisted = await prisma.ticket.findUnique({
        where: { id: issuedFirst.id },
      });
      expect(persisted).toMatchObject({
        status: TicketStatus.ONGOING,
        handledByUser: fixture.staff.id,
      });
      expect(persisted?.handledAt).not.toBeNull();
    });

    it('does not serve an out-of-scope ticket from another service or organization', async () => {
      const fixture = await buildFixture({ withSecondService: true });
      const otherFixture = await buildFixture();
      const otherServiceTicket = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.secondService!.id,
        ticketNo: 'SEC-001',
      });
      const otherOrganizationTicket = await createTicketRecord(prisma, {
        orgId: otherFixture.organization.id,
        serviceId: otherFixture.service.id,
        ticketNo: 'PRI-001',
      });

      await request(server)
        .post('/api/ticket/serve-next')
        .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
        .send({})
        .expect(404);

      await expect(
        prisma.ticket.findUnique({ where: { id: otherServiceTicket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.PENDING });
      await expect(
        prisma.ticket.findUnique({
          where: { id: otherOrganizationTicket.id },
        }),
      ).resolves.toMatchObject({ status: TicketStatus.PENDING });
    });
  });

  describe('complete ticket route', () => {
    async function ongoingFixture() {
      const fixture = await buildFixture();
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
      return { fixture, ticket, queueRecord };
    }

    it('rejects a request without an access token and leaves ticket and counters unchanged', async () => {
      const { ticket, queueRecord } = await ongoingFixture();

      await request(server)
        .post('/api/ticket/completed')
        .send({ ticketId: ticket.id, status: TicketStatus.COMPLETED })
        .expect(401);

      await expect(
        prisma.ticket.findUnique({ where: { id: ticket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.ONGOING });
      await expect(
        prisma.queueRecord.findUnique({ where: { id: queueRecord.id } }),
      ).resolves.toMatchObject({ noOfTicketsServed: 0 });
    });

    it('rejects Manager and Admin users because completion is Staff-only', async () => {
      const { fixture, ticket, queueRecord } = await ongoingFixture();

      for (const user of [fixture.manager, fixture.admin]) {
        await request(server)
          .post('/api/ticket/completed')
          .set('Authorization', `Bearer ${await accessToken(user)}`)
          .send({ ticketId: ticket.id, status: TicketStatus.COMPLETED })
          .expect(403);
      }

      await expect(
        prisma.ticket.findUnique({ where: { id: ticket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.ONGOING });
      await expect(
        prisma.queueRecord.findUnique({ where: { id: queueRecord.id } }),
      ).resolves.toMatchObject({ noOfTicketsServed: 0 });
    });

    it('rejects a malformed ticket ID or unsupported status and leaves ticket and counters unchanged', async () => {
      const { fixture, ticket, queueRecord } = await ongoingFixture();
      const token = await accessToken(fixture.staff);

      await request(server)
        .post('/api/ticket/completed')
        .set('Authorization', `Bearer ${token}`)
        .send({ ticketId: 'not-a-uuid', status: TicketStatus.COMPLETED })
        .expect(400);
      await request(server)
        .post('/api/ticket/completed')
        .set('Authorization', `Bearer ${token}`)
        .send({ ticketId: ticket.id, status: 'finished' })
        .expect(400);

      await expect(
        prisma.ticket.findUnique({ where: { id: ticket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.ONGOING });
      await expect(
        prisma.queueRecord.findUnique({ where: { id: queueRecord.id } }),
      ).resolves.toMatchObject({
        noOfTicketsServed: 0,
        noOfnoShowTickets: 0,
      });
    });

    it('completes a valid ticket as the serving Staff user and updates the matching daily counter', async () => {
      const { fixture, ticket, queueRecord } = await ongoingFixture();

      const response = await request(server)
        .post('/api/ticket/completed')
        .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
        .send({ ticketId: ticket.id, status: TicketStatus.COMPLETED })
        .expect(201);

      expect(response.body.data.status).toBe(TicketStatus.COMPLETED);

      const persistedTicket = await prisma.ticket.findUnique({
        where: { id: ticket.id },
      });
      expect(persistedTicket).toMatchObject({ status: TicketStatus.COMPLETED });
      expect(persistedTicket?.completedAt).not.toBeNull();
      expect(persistedTicket?.timeSpent).toBeGreaterThanOrEqual(0);

      await expect(
        prisma.queueRecord.findUnique({ where: { id: queueRecord.id } }),
      ).resolves.toMatchObject({
        noOfTicketsServed: 1,
        noOfnoShowTickets: 0,
      });
    });

    it('returns the documented safe error for a ticket owned by another organization or service', async () => {
      const fixture = await buildFixture({ withSecondService: true });
      const otherFixture = await buildFixture();
      const otherServiceTicket = await createTicketRecord(prisma, {
        orgId: fixture.organization.id,
        serviceId: fixture.secondService!.id,
        ticketNo: 'SEC-001',
        status: TicketStatus.ONGOING,
        handledByUser: fixture.secondStaff!.id,
        handledAt: new Date(),
      });
      const otherServiceQueue = await prisma.queueRecord.create({
        data: {
          orgId: fixture.organization.id,
          serviceId: fixture.secondService!.id,
          date: startOfUtcDay(new Date()),
          totalTicketsDisbursed: 1,
        },
      });
      const otherOrganizationTicket = await createTicketRecord(prisma, {
        orgId: otherFixture.organization.id,
        serviceId: otherFixture.service.id,
        ticketNo: 'PRI-001',
        status: TicketStatus.ONGOING,
        handledByUser: otherFixture.staff.id,
        handledAt: new Date(),
      });
      const otherOrganizationQueue = await prisma.queueRecord.create({
        data: {
          orgId: otherFixture.organization.id,
          serviceId: otherFixture.service.id,
          date: startOfUtcDay(new Date()),
          totalTicketsDisbursed: 1,
        },
      });
      const token = await accessToken(fixture.staff);

      await request(server)
        .post('/api/ticket/completed')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ticketId: otherServiceTicket.id,
          status: TicketStatus.COMPLETED,
        })
        .expect(404);
      await request(server)
        .post('/api/ticket/completed')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ticketId: otherOrganizationTicket.id,
          status: TicketStatus.COMPLETED,
        })
        .expect(404);

      await expect(
        prisma.ticket.findUnique({ where: { id: otherServiceTicket.id } }),
      ).resolves.toMatchObject({ status: TicketStatus.ONGOING });
      await expect(
        prisma.ticket.findUnique({
          where: { id: otherOrganizationTicket.id },
        }),
      ).resolves.toMatchObject({ status: TicketStatus.ONGOING });
      await expect(
        prisma.queueRecord.findUnique({ where: { id: otherServiceQueue.id } }),
      ).resolves.toMatchObject({ noOfTicketsServed: 0 });
      await expect(
        prisma.queueRecord.findUnique({
          where: { id: otherOrganizationQueue.id },
        }),
      ).resolves.toMatchObject({ noOfTicketsServed: 0 });
    });
  });
});
