import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import {
  TicketStatus,
  type TicketStatusType,
} from '../../common/enums/ticket-status.enum.js';
import { buildOrganization } from '../../../test/factories/organization.factory.js';
import {
  buildQueueRecord,
  startOfUtcDay,
} from '../../../test/factories/queue-record.factory.js';
import { buildService } from '../../../test/factories/service.factory.js';
import { buildTicket } from '../../../test/factories/ticket.factory.js';
import { buildStaff, buildUser } from '../../../test/factories/user.factory.js';
import {
  createPrismaMock,
  type MockFn,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import { MlPredictionService } from '../ml-prediction/ml-prediction.service.js';
import type { CompleteTicketDto } from './dto/complete-ticket.dto.js';
import type { CreateTicketDto } from './dto/create-ticket.dto.js';
import { TicketService } from './ticket.service.js';

type TransactionMock = {
  ticket: {
    findUnique: MockFn;
    findUniqueOrThrow: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
  };
  queueRecord: {
    upsert: MockFn;
    update: MockFn;
  };
};

describe('TicketService', () => {
  let service: TicketService;
  let prisma: PrismaMock;
  let tx: TransactionMock;
  let predictionService: { processQueuePrediction: MockFn };

  const fixedNow = new Date('2026-02-03T10:00:00.000Z');
  const organization = buildOrganization({
    id: 'org-1',
    name: 'Acme Health',
    orgCode: 'ACME1',
    availability: 'weekdays',
  });
  const otherOrganization = buildOrganization({
    id: 'org-2',
    name: 'Other Health',
    orgCode: 'OTHER1',
    availability: 'always_open',
  });
  const primaryService = buildService({
    id: 'service-1',
    orgId: organization.id,
    name: 'General',
    queuePrefix: 'GEN',
    avgTime: 5,
  });
  const otherService = buildService({
    id: 'service-2',
    orgId: otherOrganization.id,
    name: 'Billing',
    queuePrefix: 'OTH',
    avgTime: 7,
  });
  const serviceWithOrganization = {
    ...primaryService,
    organization: {
      name: organization.name,
      availability: organization.availability,
    },
  };
  const otherServiceWithOrganization = {
    ...otherService,
    organization: {
      name: otherOrganization.name,
      availability: otherOrganization.availability,
    },
  };
  const staff = buildStaff({
    id: 'staff-1',
    orgId: organization.id,
    serviceId: primaryService.id,
    organization,
  });
  const otherStaff = buildUser({
    id: 'staff-2',
    orgId: organization.id,
    serviceId: primaryService.id,
    role: 'STAFF',
    organization,
  });

  function createTicketData(
    overrides: Partial<CreateTicketDto> = {},
  ): CreateTicketDto {
    return {
      name: 'Jane Customer',
      phone: '08012345678',
      orgId: organization.id,
      serviceId: primaryService.id,
      source: 'web',
      ...overrides,
    };
  }

  function completeTicketData(
    overrides: Partial<CompleteTicketDto> = {},
  ): CompleteTicketDto {
    return {
      ticketId: 'ticket-1',
      status: TicketStatus.COMPLETED,
      ...overrides,
    };
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);

    prisma = createPrismaMock();
    tx = {
      ticket: {
        findUnique: vi.fn(),
        findUniqueOrThrow: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      queueRecord: {
        upsert: vi.fn(),
        update: vi.fn(),
      },
    };
    prisma.$transaction.mockImplementation(
      async (callback: (client: TransactionMock) => unknown) => callback(tx),
    );

    predictionService = { processQueuePrediction: vi.fn() };
    predictionService.processQueuePrediction.mockResolvedValue({
      estimatedWaitRawMinutes: 12,
      predictedPeopleInLine: 3,
      ticketNumber: 1,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TicketService,
        { provide: PrismaService, useValue: prisma },
        { provide: MlPredictionService, useValue: predictionService },
      ],
    }).compile();

    service = module.get(TicketService);

    prisma.service.findUnique.mockResolvedValue(serviceWithOrganization);
    tx.queueRecord.upsert.mockResolvedValue(
      buildQueueRecord({
        totalTicketsDisbursed: 1,
        date: startOfUtcDay(fixedNow),
      }),
    );
    tx.ticket.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) =>
        buildTicket({
          id: 'ticket-1',
          ...(data as object),
        }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('getOrgServices', () => {
    const organizationWithServices = {
      id: organization.id,
      name: organization.name,
      orgCode: organization.orgCode,
      location: organization.location,
      services: [
        { id: 'service-2', name: 'Billing' },
        { id: 'service-1', name: 'General' },
      ],
    };

    it('returns the organization identity and its service ids and names', async () => {
      prisma.organization.findUnique.mockResolvedValue(
        organizationWithServices,
      );

      const result = await service.getOrgServices(organization.orgCode);

      expect(prisma.organization.findUnique).toHaveBeenCalledWith({
        where: { orgCode: organization.orgCode },
        select: {
          id: true,
          name: true,
          orgCode: true,
          location: true,
          services: {
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          },
        },
      });
      expect(result).toEqual(organizationWithServices);
    });

    it('returns a not-found result for an unknown organization code', async () => {
      prisma.organization.findUnique.mockResolvedValue(null);

      await expect(service.getOrgServices('UNKNOWN')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns an empty service collection when the organization has no services', async () => {
      prisma.organization.findUnique.mockResolvedValue({
        ...organizationWithServices,
        services: [],
      });

      await expect(
        service.getOrgServices(organization.orgCode),
      ).resolves.toMatchObject({ services: [] });
    });

    it('returns services in the documented name order', async () => {
      const orderedServices = [
        { id: 'service-2', name: 'Billing' },
        { id: 'service-1', name: 'General' },
      ];
      prisma.organization.findUnique.mockResolvedValue({
        ...organizationWithServices,
        services: orderedServices,
      });

      const result = await service.getOrgServices(organization.orgCode);

      expect(result.services.map((item) => item.name)).toEqual([
        'Billing',
        'General',
      ]);
      expect(prisma.organization.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            services: expect.objectContaining({ orderBy: { name: 'asc' } }),
          }),
        }),
      );
    });

    it('does not expose unrelated organization or service fields', async () => {
      prisma.organization.findUnique.mockResolvedValue(
        organizationWithServices,
      );

      const result = await service.getOrgServices(organization.orgCode);

      expect(Object.keys(result).sort()).toEqual([
        'id',
        'location',
        'name',
        'orgCode',
        'services',
      ]);
      expect(result.services[0]).toEqual({
        id: 'service-2',
        name: 'Billing',
      });
    });
  });

  describe('getTodayPendingTickets', () => {
    const ticketCreatedAt = new Date('2026-02-03T09:30:00.000Z');
    const todayCreatedAt = {
      gte: new Date('2026-02-03T00:00:00.000Z'),
      lt: new Date('2026-02-04T00:00:00.000Z'),
    };
    const pendingRow = (overrides: Record<string, unknown> = {}) => ({
      id: 'ticket-3',
      orgId: organization.id,
      serviceId: primaryService.id,
      ticketNo: 'GEN-003',
      status: TicketStatus.PENDING,
      createdAt: ticketCreatedAt,
      organization: { name: organization.name },
      service: { name: primaryService.name, avgTime: primaryService.avgTime },
      ...overrides,
    });

    it('returns matching pending tickets with same-day queue position and estimate', async () => {
      prisma.ticket.findMany.mockResolvedValue([pendingRow()]);
      prisma.ticket.count.mockResolvedValue(2);

      const result = await service.getTodayPendingTickets({
        phone: ' 08012345678 ',
        name: ' Jane Customer ',
      });

      expect(prisma.ticket.findMany).toHaveBeenCalledWith({
        where: {
          phone: '08012345678',
          name: { equals: 'Jane Customer', mode: 'insensitive' },
          status: TicketStatus.PENDING,
          createdAt: todayCreatedAt,
        },
        select: {
          id: true,
          orgId: true,
          serviceId: true,
          ticketNo: true,
          status: true,
          createdAt: true,
          organization: { select: { name: true } },
          service: { select: { name: true, avgTime: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(prisma.ticket.count).toHaveBeenCalledWith({
        where: {
          orgId: organization.id,
          serviceId: primaryService.id,
          status: TicketStatus.PENDING,
          createdAt: {
            gte: new Date('2026-02-03T00:00:00.000Z'),
            lt: ticketCreatedAt,
          },
        },
      });
      expect(result).toEqual([
        {
          organization: organization.name,
          service: primaryService.name,
          ticketNo: 'GEN-003',
          status: TicketStatus.PENDING,
          createdAt: ticketCreatedAt,
          peopleInLine: 2,
          estimatedWaitTime: 10,
        },
      ]);
    });

    it('calculates each ticket independently using its own creation day', async () => {
      const older = new Date('2026-02-03T08:00:00.000Z');
      prisma.ticket.findMany.mockResolvedValue([
        pendingRow(),
        pendingRow({
          id: 'ticket-2',
          ticketNo: 'GEN-002',
          createdAt: older,
          service: { name: otherService.name, avgTime: 7 },
        }),
      ]);
      prisma.ticket.count.mockResolvedValueOnce(2).mockResolvedValueOnce(4);

      const result = await service.getTodayPendingTickets({
        phone: '08012345678',
        name: 'Jane Customer',
      });

      expect(prisma.ticket.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ createdAt: todayCreatedAt }),
        }),
      );
      expect(prisma.ticket.count).toHaveBeenCalledTimes(2);
      expect(prisma.ticket.count).toHaveBeenNthCalledWith(2, {
        where: {
          orgId: organization.id,
          serviceId: primaryService.id,
          status: TicketStatus.PENDING,
          createdAt: {
            gte: new Date('2026-02-03T00:00:00.000Z'),
            lt: older,
          },
        },
      });
      expect(result.map((ticket) => ticket.estimatedWaitTime)).toEqual([
        10, 28,
      ]);
    });

    it('always restricts lookups to pending tickets created today', async () => {
      prisma.ticket.findMany.mockResolvedValue([]);

      await expect(
        service.getTodayPendingTickets({
          phone: '08012345678',
          name: 'Jane Customer',
        }),
      ).resolves.toEqual([]);

      expect(prisma.ticket.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            phone: '08012345678',
            name: { equals: 'Jane Customer', mode: 'insensitive' },
            status: TicketStatus.PENDING,
            createdAt: todayCreatedAt,
          },
        }),
      );
      expect(prisma.ticket.count).not.toHaveBeenCalled();
    });
  });

  describe('createTicket', () => {
    it('creates a pending ticket for a service belonging to the organization', async () => {
      const result = await service.createTicket(createTicketData());

      expect(result).toMatchObject({
        orgId: organization.id,
        serviceId: primaryService.id,
        status: TicketStatus.PENDING,
      });
      expect(tx.ticket.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          orgId: organization.id,
          serviceId: primaryService.id,
          source: 'web',
          status: TicketStatus.PENDING,
          ticketNo: 'GEN-001',
        }),
      });
    });

    it.each(['web', 'whatsApp', 'sms', 'ussd'] as const)(
      'preserves the %s source on the ticket',
      async (source) => {
        await service.createTicket(createTicketData({ source }));

        expect(predictionService.processQueuePrediction).toHaveBeenCalledWith(
          organization.id,
          expect.objectContaining({ bookingSource: source }),
        );
        expect(tx.ticket.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ source }),
        });
      },
    );

    it('applies the documented web default when no source is supplied', async () => {
      const { source: _source, ...dataWithoutSource } = createTicketData();

      await service.createTicket(dataWithoutSource as CreateTicketDto);

      expect(predictionService.processQueuePrediction).toHaveBeenCalledWith(
        organization.id,
        expect.objectContaining({ bookingSource: 'web' }),
      );
      expect(tx.ticket.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ source: 'web' }),
      });
    });

    it('returns not found and writes nothing when the service does not exist', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(
        service.createTicket(createTicketData()),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.queueRecord.upsert).not.toHaveBeenCalled();
      expect(tx.ticket.create).not.toHaveBeenCalled();
    });

    it('returns a scope-safe not found when the service belongs to another organization', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(
        service.createTicket(
          createTicketData({
            serviceId: otherService.id,
            orgId: organization.id,
          }),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.service.findUnique).toHaveBeenCalledWith({
        where: { id: otherService.id, orgId: organization.id },
        include: {
          organization: { select: { name: true, availability: true } },
        },
      });
      expect(tx.queueRecord.upsert).not.toHaveBeenCalled();
      expect(tx.ticket.create).not.toHaveBeenCalled();
    });

    it('uses the always-open facility classification for an always-open organization', async () => {
      prisma.service.findUnique.mockResolvedValue(otherServiceWithOrganization);

      await service.createTicket(
        createTicketData({
          orgId: otherOrganization.id,
          serviceId: otherService.id,
        }),
      );

      expect(predictionService.processQueuePrediction).toHaveBeenCalledWith(
        otherOrganization.id,
        expect.objectContaining({ facilityModel: 'Continuous_24_7' }),
      );
    });

    it('uses the standard-hours facility classification for a weekday organization', async () => {
      await service.createTicket(createTicketData());

      expect(predictionService.processQueuePrediction).toHaveBeenCalledWith(
        organization.id,
        expect.objectContaining({ facilityModel: 'Standard_9to5' }),
      );
    });

    it('passes the documented prediction input to the ML boundary', async () => {
      await service.createTicket(createTicketData({ phone: '08099999999' }));

      expect(predictionService.processQueuePrediction).toHaveBeenCalledWith(
        organization.id,
        {
          timestamp: fixedNow.toISOString(),
          facilityModel: 'Standard_9to5',
          facilityName: organization.name,
          bookingSource: 'web',
          phoneNumber: '08099999999',
        },
      );
    });

    it('returns the wait-time estimate supplied by prediction', async () => {
      predictionService.processQueuePrediction.mockResolvedValue({
        estimatedWaitRawMinutes: 17,
        predictedPeopleInLine: 4,
        ticketNumber: 1,
      });

      const result = await service.createTicket(createTicketData());

      expect(result.estimatedWaitTIme).toBe(17);
    });

    it('falls back to average time times people ahead when prediction has no estimate', async () => {
      predictionService.processQueuePrediction.mockResolvedValue({
        error: 'Service Timeout',
      });
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({
          totalTicketsDisbursed: 5,
          noOfTicketsServed: 1,
          noOfnoShowTickets: 1,
          date: startOfUtcDay(fixedNow),
        }),
      );

      const result = await service.createTicket(createTicketData());

      expect(result.peopleInLine).toBe(2);
      expect(result.estimatedWaitTIme).toBe(10);
    });

    it('uses the average-time fallback when prediction returns zero minutes', async () => {
      predictionService.processQueuePrediction.mockResolvedValue({
        estimatedWaitRawMinutes: 0,
        predictedPeopleInLine: 2,
        ticketNumber: 1,
      });
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({
          totalTicketsDisbursed: 4,
          noOfTicketsServed: 1,
          noOfnoShowTickets: 0,
          date: startOfUtcDay(fixedNow),
        }),
      );

      const result = await service.createTicket(createTicketData());

      expect(result.peopleInLine).toBe(2);
      expect(result.estimatedWaitTIme).toBe(10);
    });

    it('initializes the first daily queue count and padded ticket number', async () => {
      const date = startOfUtcDay(fixedNow);
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({ totalTicketsDisbursed: 1, date }),
      );

      const result = await service.createTicket(createTicketData());

      expect(tx.queueRecord.upsert).toHaveBeenCalledWith({
        where: {
          orgId_serviceId_date: {
            orgId: organization.id,
            serviceId: primaryService.id,
            date,
          },
        },
        update: { totalTicketsDisbursed: { increment: 1 } },
        create: {
          orgId: organization.id,
          serviceId: primaryService.id,
          date,
          totalTicketsDisbursed: 1,
        },
      });
      expect(result.ticketNo).toBe('GEN-001');
    });

    it('increments the daily total and generates the next ticket number', async () => {
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({
          totalTicketsDisbursed: 2,
          date: startOfUtcDay(fixedNow),
        }),
      );

      const result = await service.createTicket(createTicketData());

      expect(result.ticketNo).toBe('GEN-002');
      expect(tx.ticket.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ ticketNo: 'GEN-002' }),
      });
    });

    it('maintains an independent sequence for another organization and service', async () => {
      prisma.service.findUnique.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          where.id === otherService.id
            ? otherServiceWithOrganization
            : serviceWithOrganization,
      );
      tx.queueRecord.upsert.mockImplementation(
        async ({ where }: { where: { orgId_serviceId_date: object } }) =>
          buildQueueRecord({
            totalTicketsDisbursed: 1,
            date: startOfUtcDay(fixedNow),
            ...where.orgId_serviceId_date,
          }),
      );

      await service.createTicket(createTicketData());
      await service.createTicket(
        createTicketData({
          orgId: otherOrganization.id,
          serviceId: otherService.id,
        }),
      );

      const keys = tx.queueRecord.upsert.mock.calls.map(
        (call) =>
          (
            call[0] as {
              where: { orgId_serviceId_date: Record<string, unknown> };
            }
          ).where.orgId_serviceId_date,
      );
      expect(keys).toEqual([
        {
          orgId: organization.id,
          serviceId: primaryService.id,
          date: startOfUtcDay(fixedNow),
        },
        {
          orgId: otherOrganization.id,
          serviceId: otherService.id,
          date: startOfUtcDay(fixedNow),
        },
      ]);
      expect(
        tx.ticket.create.mock.calls.map((call) => call[0].data.ticketNo),
      ).toEqual(['GEN-001', 'OTH-001']);
    });

    it('starts a new daily sequence when the UTC date changes', async () => {
      await service.createTicket(createTicketData());

      vi.setSystemTime(new Date('2026-02-04T00:01:00.000Z'));
      await service.createTicket(createTicketData());

      const dates = tx.queueRecord.upsert.mock.calls.map(
        (call) =>
          (
            call[0] as {
              where: { orgId_serviceId_date: { date: Date } };
            }
          ).where.orgId_serviceId_date.date,
      );
      expect(dates.map((date) => date.toISOString())).toEqual([
        '2026-02-03T00:00:00.000Z',
        '2026-02-04T00:00:00.000Z',
      ]);
    });

    it('does not truncate a daily sequence that exceeds three digits', async () => {
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({
          totalTicketsDisbursed: 1000,
          date: startOfUtcDay(fixedNow),
        }),
      );

      const result = await service.createTicket(createTicketData());

      expect(result.ticketNo).toBe('GEN-1000');
    });

    it('excludes completed and no-show tickets and the new ticket from people ahead', async () => {
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({
          totalTicketsDisbursed: 10,
          noOfTicketsServed: 2,
          noOfnoShowTickets: 1,
          date: startOfUtcDay(fixedNow),
        }),
      );

      const result = await service.createTicket(createTicketData());

      expect(result.peopleInLine).toBe(6);
    });

    it('calculates people ahead using the documented queue definition when tickets are ongoing', async () => {
      tx.queueRecord.upsert.mockResolvedValue(
        buildQueueRecord({
          totalTicketsDisbursed: 6,
          noOfTicketsServed: 1,
          noOfnoShowTickets: 0,
          date: startOfUtcDay(fixedNow),
        }),
      );

      const result = await service.createTicket(createTicketData());

      expect(result.peopleInLine).toBe(4);
      expect(tx.ticket.findMany).not.toHaveBeenCalled();
    });

    it('rolls back the daily queue counter when ticket persistence fails', async () => {
      let persistedTotal = 0;
      let persistedTicket: Record<string, unknown> | null = null;
      tx.queueRecord.upsert.mockImplementation(async () => {
        persistedTotal += 1;
        return buildQueueRecord({
          totalTicketsDisbursed: persistedTotal,
          date: startOfUtcDay(fixedNow),
        });
      });
      tx.ticket.create.mockImplementation(async () => {
        throw new Error('ticket insert failed');
      });
      prisma.$transaction.mockImplementation(
        async (callback: (client: TransactionMock) => unknown) => {
          const snapshot = { persistedTotal, persistedTicket };
          try {
            return await callback(tx);
          } catch (error) {
            persistedTotal = snapshot.persistedTotal;
            persistedTicket = snapshot.persistedTicket;
            throw error;
          }
        },
      );

      await expect(service.createTicket(createTicketData())).rejects.toThrow(
        'ticket insert failed',
      );

      expect(persistedTotal).toBe(0);
      expect(persistedTicket).toBeNull();
    });

    it('does not create a ticket when the daily queue counter update fails', async () => {
      tx.queueRecord.upsert.mockRejectedValue(
        new Error('queue counter failed'),
      );

      await expect(service.createTicket(createTicketData())).rejects.toThrow(
        'queue counter failed',
      );

      expect(tx.ticket.create).not.toHaveBeenCalled();
    });

    it('gives concurrent tickets distinct sequential numbers and a matching total', async () => {
      let total = 0;
      let chain: Promise<unknown> = Promise.resolve();
      tx.queueRecord.upsert.mockImplementation(
        (args: { where: { orgId_serviceId_date: { date: Date } } }) => {
          const run = chain.then(() => {
            total = total === 0 ? 1 : total + 1;
            return buildQueueRecord({
              totalTicketsDisbursed: total,
              date: args.where.orgId_serviceId_date.date,
            });
          });
          chain = run.then(() => undefined);
          return run;
        },
      );

      const [first, second] = await Promise.all([
        service.createTicket(createTicketData()),
        service.createTicket(createTicketData()),
      ]);

      expect([first.ticketNo, second.ticketNo].sort()).toEqual([
        'GEN-001',
        'GEN-002',
      ]);
      expect(total).toBe(2);
    });
  });

  describe('serveNext', () => {
    const pendingTicket = buildTicket({
      id: 'ticket-1',
      orgId: organization.id,
      serviceId: primaryService.id,
      status: TicketStatus.PENDING,
      createdAt: new Date(fixedNow.getTime() - 3.9 * 60 * 1000),
    });

    beforeEach(() => {
      tx.ticket.findFirst.mockResolvedValue(pendingTicket);
      tx.ticket.updateMany.mockResolvedValue({ count: 1 });
      tx.ticket.findUniqueOrThrow.mockResolvedValue({
        ...pendingTicket,
        status: TicketStatus.ONGOING,
        handledByUser: staff.id,
        handledAt: fixedNow,
        waitTime: 3,
      });
    });

    it('selects the earliest pending ticket for the Staff organization and service', async () => {
      const result = await service.serveNext(staff);

      expect(tx.ticket.findFirst).toHaveBeenCalledWith({
        where: {
          orgId: organization.id,
          serviceId: primaryService.id,
          status: TicketStatus.PENDING,
        },
        orderBy: [{ createdAt: 'asc' }, { ticketNo: 'asc' }],
      });
      expect(result.id).toBe(pendingTicket.id);
    });

    it('uses the queue sequence number to break a shared-timestamp tie', async () => {
      await service.serveNext(staff);

      expect(tx.ticket.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ createdAt: 'asc' }, { ticketNo: 'asc' }],
        }),
      );
    });

    it('rejects a Staff user without a service assignment', async () => {
      await expect(
        service.serveNext({ ...staff, serviceId: null }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
    });

    it('returns not found when no pending ticket exists for the assigned service', async () => {
      tx.ticket.findFirst.mockResolvedValue(null);

      await expect(service.serveNext(staff)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
    });

    it('does not serve a pending ticket from another service or organization', async () => {
      tx.ticket.findFirst.mockResolvedValue(null);

      await expect(service.serveNext(staff)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(tx.ticket.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            orgId: organization.id,
            serviceId: primaryService.id,
          }),
        }),
      );
      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
    });

    it('changes the selected ticket to ongoing and records the handling Staff user and time', async () => {
      await service.serveNext(staff);

      expect(tx.ticket.updateMany).toHaveBeenCalledWith({
        where: { id: pendingTicket.id, status: TicketStatus.PENDING },
        data: {
          status: TicketStatus.ONGOING,
          handledByUser: staff.id,
          handledAt: fixedNow,
          waitTime: 3,
        },
      });
    });

    it('records the elapsed wait time in whole minutes', async () => {
      await service.serveNext(staff);

      const data = tx.ticket.updateMany.mock.calls[0]?.[0].data as {
        waitTime: number;
      };
      expect(data.waitTime).toBe(3);
    });

    it('never assigns one ticket to two concurrent Staff users and loses no pending ticket', async () => {
      const tickets = [
        buildTicket({
          id: 'ticket-1',
          ticketNo: 'GEN-001',
          orgId: organization.id,
          serviceId: primaryService.id,
        }),
        buildTicket({
          id: 'ticket-2',
          ticketNo: 'GEN-002',
          orgId: organization.id,
          serviceId: primaryService.id,
        }),
      ];
      const claimed = new Set<string>();

      tx.ticket.findFirst.mockImplementation(async () => {
        return tickets.find((ticket) => !claimed.has(ticket.id)) ?? null;
      });
      tx.ticket.updateMany.mockImplementation(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          if (claimed.has(where.id)) return { count: 0 };
          claimed.add(where.id);
          Object.assign(
            tickets.find((ticket) => ticket.id === where.id)!,
            data,
          );
          return { count: 1 };
        },
      );
      tx.ticket.findUniqueOrThrow.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          tickets.find((ticket) => ticket.id === where.id)!,
      );

      const results = await Promise.all([
        service.serveNext(staff),
        service.serveNext(otherStaff),
      ]);

      expect(results.map((ticket) => ticket.id).sort()).toEqual([
        'ticket-1',
        'ticket-2',
      ]);
      expect(claimed.size).toBe(2);
      expect(tx.ticket.updateMany).toHaveBeenCalled();
    });
  });

  describe('ticketCompleted', () => {
    const handledAt = new Date(fixedNow.getTime() - 10 * 60 * 1000);
    const ongoingTicket = buildTicket({
      id: 'ticket-1',
      orgId: organization.id,
      serviceId: primaryService.id,
      status: TicketStatus.ONGOING,
      handledByUser: staff.id,
      handledAt,
    });

    beforeEach(() => {
      tx.ticket.findUnique.mockResolvedValue(ongoingTicket);
      tx.ticket.updateMany.mockResolvedValue({ count: 1 });
      tx.queueRecord.update.mockResolvedValue({});
    });

    it('completes an ongoing ticket assigned to the Staff user and records time spent', async () => {
      const completedTicket = {
        ...ongoingTicket,
        status: TicketStatus.COMPLETED,
        completedAt: fixedNow,
        timeSpent: 10,
      };
      tx.ticket.findUniqueOrThrow.mockResolvedValue(completedTicket);

      const result = await service.ticketCompleted(staff, completeTicketData());

      expect(tx.ticket.updateMany).toHaveBeenCalledWith({
        where: {
          id: ongoingTicket.id,
          status: TicketStatus.ONGOING,
          handledByUser: staff.id,
        },
        data: {
          status: TicketStatus.COMPLETED,
          completedAt: fixedNow,
          timeSpent: 10,
        },
      });
      expect(result.status).toBe(TicketStatus.COMPLETED);
    });

    it('marks an ongoing ticket as no-show and records time spent', async () => {
      const noShowTicket = {
        ...ongoingTicket,
        status: TicketStatus.NO_SHOW,
        completedAt: fixedNow,
        timeSpent: 10,
      };
      tx.ticket.findUniqueOrThrow.mockResolvedValue(noShowTicket);

      const result = await service.ticketCompleted(
        staff,
        completeTicketData({ status: TicketStatus.NO_SHOW }),
      );

      expect(tx.ticket.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: TicketStatus.NO_SHOW,
            completedAt: fixedNow,
            timeSpent: 10,
          }),
        }),
      );
      expect(result.status).toBe(TicketStatus.NO_SHOW);
    });

    it('returns not found for a ticket that does not exist without changing counters', async () => {
      tx.ticket.findUnique.mockResolvedValue(null);

      await expect(
        service.ticketCompleted(staff, completeTicketData()),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
      expect(tx.queueRecord.update).not.toHaveBeenCalled();
    });

    it('returns not found for a ticket from another organization without changing counters', async () => {
      tx.ticket.findUnique.mockResolvedValue({
        ...ongoingTicket,
        orgId: otherOrganization.id,
      });

      await expect(
        service.ticketCompleted(staff, completeTicketData()),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
      expect(tx.queueRecord.update).not.toHaveBeenCalled();
    });

    it('returns not found for a ticket from another service without changing counters', async () => {
      tx.ticket.findUnique.mockResolvedValue({
        ...ongoingTicket,
        serviceId: otherService.id,
      });

      await expect(
        service.ticketCompleted(staff, completeTicketData()),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
      expect(tx.queueRecord.update).not.toHaveBeenCalled();
    });

    it('rejects completing a pending ticket and leaves counters unchanged', async () => {
      tx.ticket.findUnique.mockResolvedValue({
        ...ongoingTicket,
        status: TicketStatus.PENDING,
      });

      await expect(
        service.ticketCompleted(staff, completeTicketData()),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);

      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
      expect(tx.queueRecord.update).not.toHaveBeenCalled();
    });

    it.each([TicketStatus.COMPLETED, TicketStatus.NO_SHOW])(
      'rejects a repeated transition from %s without incrementing counters again',
      async (status) => {
        tx.ticket.findUnique.mockResolvedValue({
          ...ongoingTicket,
          status,
        });

        await expect(
          service.ticketCompleted(staff, completeTicketData()),
        ).rejects.toBeInstanceOf(UnprocessableEntityException);

        expect(tx.ticket.updateMany).not.toHaveBeenCalled();
        expect(tx.queueRecord.update).not.toHaveBeenCalled();
      },
    );

    it('rejects completion by a different Staff user and leaves counters unchanged', async () => {
      await expect(
        service.ticketCompleted(otherStaff, completeTicketData()),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);

      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
      expect(tx.queueRecord.update).not.toHaveBeenCalled();
    });

    it('returns a domain error when the handling time is missing', async () => {
      tx.ticket.findUnique.mockResolvedValue({
        ...ongoingTicket,
        handledAt: null,
      });

      await expect(
        service.ticketCompleted(staff, completeTicketData()),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);

      expect(tx.ticket.updateMany).not.toHaveBeenCalled();
      expect(tx.queueRecord.update).not.toHaveBeenCalled();
    });

    it('increments the served counter exactly once for a completed ticket', async () => {
      tx.ticket.findUniqueOrThrow.mockResolvedValue({
        ...ongoingTicket,
        status: TicketStatus.COMPLETED,
      });

      await service.ticketCompleted(staff, completeTicketData());

      expect(tx.queueRecord.update).toHaveBeenCalledTimes(1);
      expect(tx.queueRecord.update).toHaveBeenCalledWith({
        where: {
          orgId_serviceId_date: {
            orgId: organization.id,
            serviceId: primaryService.id,
            date: startOfUtcDay(fixedNow),
          },
        },
        data: { noOfTicketsServed: { increment: 1 } },
      });
    });

    it('increments only the no-show counter for a no-show ticket', async () => {
      tx.ticket.findUniqueOrThrow.mockResolvedValue({
        ...ongoingTicket,
        status: TicketStatus.NO_SHOW,
      });

      await service.ticketCompleted(
        staff,
        completeTicketData({ status: TicketStatus.NO_SHOW }),
      );

      expect(tx.queueRecord.update).toHaveBeenCalledTimes(1);
      expect(tx.queueRecord.update).toHaveBeenCalledWith({
        where: {
          orgId_serviceId_date: {
            orgId: organization.id,
            serviceId: primaryService.id,
            date: startOfUtcDay(fixedNow),
          },
        },
        data: { noOfnoShowTickets: { increment: 1 } },
      });
    });

    it('rolls back the ticket change when the daily counter update fails', async () => {
      tx.queueRecord.update.mockRejectedValue(
        new Error('counter update failed'),
      );

      await expect(
        service.ticketCompleted(staff, completeTicketData()),
      ).rejects.toThrow('counter update failed');

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.ticket.updateMany).toHaveBeenCalledTimes(1);
    });

    it('allows only one of two concurrent completion requests to transition and increment', async () => {
      let currentStatus: TicketStatusType = TicketStatus.ONGOING;
      let served = 0;
      tx.ticket.findUnique.mockImplementation(async () => ({
        ...ongoingTicket,
        status: currentStatus,
      }));
      tx.ticket.updateMany.mockImplementation(
        async ({ data }: { data: { status: TicketStatusType } }) => {
          if (currentStatus !== TicketStatus.ONGOING) return { count: 0 };
          currentStatus = data.status;
          return { count: 1 };
        },
      );
      tx.ticket.findUniqueOrThrow.mockImplementation(async () => ({
        ...ongoingTicket,
        status: currentStatus,
      }));
      tx.queueRecord.update.mockImplementation(async () => {
        served += 1;
        return {};
      });

      const results = await Promise.allSettled([
        service.ticketCompleted(staff, completeTicketData()),
        service.ticketCompleted(staff, completeTicketData()),
      ]);

      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        results.filter((result) => result.status === 'rejected'),
      ).toHaveLength(1);
      expect(served).toBe(1);
    });
  });
});
