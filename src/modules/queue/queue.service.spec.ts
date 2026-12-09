import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { TicketStatus } from '../../common/enums/ticket-status.enum.js';
import {
  buildQueueRecord,
  startOfUtcDay,
} from '../../../test/factories/queue-record.factory.js';
import { buildService } from '../../../test/factories/service.factory.js';
import { buildTicket } from '../../../test/factories/ticket.factory.js';
import {
  createPrismaMock,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import { QueueService } from './queue.service.js';

describe('QueueService', () => {
  let service: QueueService;
  let prisma: PrismaMock;

  const fixedNow = new Date('2026-02-03T10:00:00.000Z');
  const today = startOfUtcDay(fixedNow);
  const orgId = 'org-1';
  const serviceId = 'service-1';
  const serviceRecord = buildService({
    id: serviceId,
    orgId,
    name: 'General',
  });

  function queueRecordWithService(
    overrides: Parameters<typeof buildQueueRecord>[0] = {},
    serviceName = 'General',
  ) {
    return {
      ...buildQueueRecord({
        orgId,
        serviceId,
        date: today,
        ...overrides,
      }),
      service: { name: serviceName },
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    prisma = createPrismaMock();
    service = new QueueService(prisma as unknown as PrismaService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('serviceQueueLiveStatus', () => {
    it('returns queue metrics and pending, ongoing, and recent completed collections', async () => {
      const pending = [
        buildTicket({
          id: 'pending-1',
          status: TicketStatus.PENDING,
          ticketNo: 'GEN-003',
          createdAt: new Date('2026-02-03T09:10:00.000Z'),
        }),
      ];
      const ongoing = [
        buildTicket({
          id: 'ongoing-1',
          status: TicketStatus.ONGOING,
          ticketNo: 'GEN-002',
          createdAt: new Date('2026-02-03T09:05:00.000Z'),
        }),
      ];
      const completed = [
        buildTicket({
          id: 'completed-1',
          status: TicketStatus.COMPLETED,
          ticketNo: 'GEN-001',
          waitTime: 4,
          createdAt: new Date('2026-02-03T09:00:00.000Z'),
        }),
      ];
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce(pending)
        .mockResolvedValueOnce(ongoing)
        .mockResolvedValueOnce(completed);
      prisma.queueRecord.findUnique.mockResolvedValue(
        buildQueueRecord({
          orgId,
          serviceId,
          date: today,
          totalTicketsDisbursed: 5,
          noOfTicketsServed: 1,
          noOfnoShowTickets: 0,
        }),
      );

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics).toEqual({
        orgId,
        serviceId,
        date: today,
        totalTicketsDisbursed: 5,
        noOfTicketsServed: 1,
        noOfnoShowTickets: 0,
        totalInQueue: 4,
        peopleWaiting: 3,
        avgWaitTimeInMins: 4,
      });
      expect(result.pendingTickets).toBe(pending);
      expect(result.ongoingTicket).toBe(ongoing);
      expect(result.completedTickets).toBe(completed);
    });

    it('returns not found for a nonexistent service', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(
        service.serviceQueueLiveStatus(orgId, serviceId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns a scope-safe not found for a service in another organization', async () => {
      prisma.service.findUnique.mockResolvedValue({
        ...serviceRecord,
        orgId: 'org-2',
      });

      await expect(
        service.serviceQueueLiveStatus(orgId, serviceId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns zero metrics and empty collections when no daily queue record exists', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics).toMatchObject({
        totalTicketsDisbursed: 0,
        noOfTicketsServed: 0,
        noOfnoShowTickets: 0,
        totalInQueue: 0,
        peopleWaiting: 0,
        avgWaitTimeInMins: 0,
      });
      expect(result.pendingTickets).toEqual([]);
      expect(result.ongoingTicket).toEqual([]);
      expect(result.completedTickets).toEqual([]);
    });

    it('preserves queue totals and returns a zero average when nothing is completed', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(
        buildQueueRecord({
          orgId,
          serviceId,
          date: today,
          totalTicketsDisbursed: 8,
          noOfTicketsServed: 2,
          noOfnoShowTickets: 1,
        }),
      );

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics).toMatchObject({
        totalTicketsDisbursed: 8,
        noOfTicketsServed: 2,
        noOfnoShowTickets: 1,
        totalInQueue: 5,
        avgWaitTimeInMins: 0,
      });
    });

    it('returns pending tickets in oldest-first order', async () => {
      const oldest = buildTicket({
        id: 'oldest',
        status: TicketStatus.PENDING,
        createdAt: new Date('2026-02-03T08:00:00.000Z'),
      });
      const newest = buildTicket({
        id: 'newest',
        status: TicketStatus.PENDING,
        createdAt: new Date('2026-02-03T09:00:00.000Z'),
      });
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([oldest, newest])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.pendingTickets.map((ticket) => ticket.id)).toEqual([
        'oldest',
        'newest',
      ]);
      expect(prisma.ticket.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: { orgId, serviceId, status: TicketStatus.PENDING },
          orderBy: { createdAt: 'asc' },
        }),
      );
    });

    it('returns ongoing ticket details in the documented order', async () => {
      const ongoing = [
        buildTicket({
          id: 'ongoing-old',
          status: TicketStatus.ONGOING,
          createdAt: new Date('2026-02-03T08:00:00.000Z'),
          handledAt: new Date('2026-02-03T08:05:00.000Z'),
        }),
        buildTicket({
          id: 'ongoing-new',
          status: TicketStatus.ONGOING,
          createdAt: new Date('2026-02-03T09:00:00.000Z'),
          handledAt: new Date('2026-02-03T09:05:00.000Z'),
        }),
      ];
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(ongoing)
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.ongoingTicket.map((ticket) => ticket.id)).toEqual([
        'ongoing-old',
        'ongoing-new',
      ]);
      expect(prisma.ticket.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { orgId, serviceId, status: TicketStatus.ONGOING },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            ticketNo: true,
            createdAt: true,
            handledAt: true,
          },
        }),
      );
    });

    it('includes completed and no-show tickets in recent terminal activity', async () => {
      const completed = [
        buildTicket({ id: 'completed-1', status: TicketStatus.COMPLETED }),
        buildTicket({ id: 'no-show-1', status: TicketStatus.NO_SHOW }),
      ];
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(completed);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.completedTickets.map((ticket) => ticket.status)).toEqual([
        TicketStatus.COMPLETED,
        TicketStatus.NO_SHOW,
      ]);
    });

    it('returns only the five most recent terminal tickets', async () => {
      const recent = [
        buildTicket({ id: 'terminal-1', status: TicketStatus.COMPLETED }),
        buildTicket({ id: 'terminal-2', status: TicketStatus.NO_SHOW }),
        buildTicket({ id: 'terminal-3', status: TicketStatus.COMPLETED }),
        buildTicket({ id: 'terminal-4', status: TicketStatus.COMPLETED }),
        buildTicket({ id: 'terminal-5', status: TicketStatus.NO_SHOW }),
      ];
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(recent);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.completedTickets).toHaveLength(5);
      expect(prisma.ticket.findMany).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      );
    });

    it('calculates total tickets still outstanding from disbursed, served, and no-show totals', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(
        buildQueueRecord({
          orgId,
          serviceId,
          date: today,
          totalTicketsDisbursed: 10,
          noOfTicketsServed: 2,
          noOfnoShowTickets: 1,
        }),
      );

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics.totalInQueue).toBe(7);
    });

    it('subtracts ongoing tickets from people waiting and clamps at zero', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          buildTicket({ id: 'ongoing-1', status: TicketStatus.ONGOING }),
          buildTicket({ id: 'ongoing-2', status: TicketStatus.ONGOING }),
          buildTicket({ id: 'ongoing-3', status: TicketStatus.ONGOING }),
        ])
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(
        buildQueueRecord({
          orgId,
          serviceId,
          date: today,
          totalTicketsDisbursed: 3,
          noOfTicketsServed: 1,
          noOfnoShowTickets: 1,
        }),
      );

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics.totalInQueue).toBe(1);
      expect(result.queueMetrics.peopleWaiting).toBe(0);
    });

    it('averages wait times for completed tickets with a wait time and rounds to the nearest minute', async () => {
      const completed = [
        buildTicket({
          id: 'completed-1',
          status: TicketStatus.COMPLETED,
          waitTime: 3,
        }),
        buildTicket({
          id: 'completed-2',
          status: TicketStatus.COMPLETED,
          waitTime: 6,
        }),
        buildTicket({
          id: 'no-show-1',
          status: TicketStatus.NO_SHOW,
          waitTime: 100,
        }),
        buildTicket({
          id: 'completed-3',
          status: TicketStatus.COMPLETED,
          waitTime: null,
        }),
      ];
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(completed);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics.avgWaitTimeInMins).toBe(5);
    });

    it('returns a zero average when no completed ticket has a recorded wait time', async () => {
      const completed = [
        buildTicket({
          id: 'completed-1',
          status: TicketStatus.COMPLETED,
          waitTime: null,
        }),
        buildTicket({
          id: 'no-show-1',
          status: TicketStatus.NO_SHOW,
          waitTime: 30,
        }),
      ];
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(completed);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      const result = await service.serviceQueueLiveStatus(orgId, serviceId);

      expect(result.queueMetrics.avgWaitTimeInMins).toBe(0);
    });

    it('does not include tickets or queue records from another service or organization', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.ticket.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prisma.queueRecord.findUnique.mockResolvedValue(null);

      await service.serviceQueueLiveStatus(orgId, serviceId);

      for (const call of prisma.ticket.findMany.mock.calls) {
        expect(call[0].where).toMatchObject({ orgId, serviceId });
      }
      expect(prisma.queueRecord.findUnique).toHaveBeenCalledWith({
        where: {
          orgId_serviceId_date: { orgId, serviceId, date: today },
        },
      });
    });
  });

  describe('overallQueueLiveStatus', () => {
    it('returns zero totals and an empty snapshot when there are no queue records today', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result).toEqual({
        stats: {
          activeQueue: 0,
          completedToday: 0,
          waitingCustomers: 0,
        },
        queueSnapshot: [],
      });
      expect(prisma.ticket.findMany).not.toHaveBeenCalled();
    });

    it('returns one snapshot entry per service queue', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService(
          { serviceId: 'service-1', totalTicketsDisbursed: 5 },
          'General',
        ),
        queueRecordWithService(
          { serviceId: 'service-2', totalTicketsDisbursed: 3 },
          'Billing',
        ),
      ]);
      prisma.ticket.findMany.mockResolvedValue([]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.queueSnapshot).toHaveLength(2);
      expect(result.queueSnapshot.map((item) => item.serviceName)).toEqual([
        'General',
        'Billing',
      ]);
    });

    it('counts the organization service queues with a record for the current UTC day', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService({ serviceId: 'service-1' }),
        queueRecordWithService({ serviceId: 'service-2' }),
        queueRecordWithService({ serviceId: 'service-3' }),
      ]);
      prisma.ticket.findMany.mockResolvedValue([]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.stats.activeQueue).toBe(3);
      expect(prisma.queueRecord.findMany).toHaveBeenCalledWith({
        where: { orgId, date: today },
        include: { service: { select: { name: true } } },
      });
    });

    it('sums served tickets only for completed today', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService({
          serviceId: 'service-1',
          noOfTicketsServed: 2,
          noOfnoShowTickets: 7,
        }),
        queueRecordWithService({
          serviceId: 'service-2',
          noOfTicketsServed: 3,
          noOfnoShowTickets: 5,
        }),
      ]);
      prisma.ticket.findMany.mockResolvedValue([]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.stats.completedToday).toBe(5);
    });

    it('subtracts served, no-show, and ongoing tickets from overall waiting customers', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService(
          {
            serviceId: 'service-1',
            totalTicketsDisbursed: 10,
            noOfTicketsServed: 2,
            noOfnoShowTickets: 1,
          },
          'General',
        ),
        queueRecordWithService(
          {
            serviceId: 'service-2',
            totalTicketsDisbursed: 5,
            noOfTicketsServed: 1,
            noOfnoShowTickets: 0,
          },
          'Billing',
        ),
      ]);
      prisma.ticket.findMany.mockResolvedValue([
        { serviceId: 'service-1' },
        { serviceId: 'service-1' },
        { serviceId: 'service-2' },
      ]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.stats.waitingCustomers).toBe(8);
    });

    it('calculates each service waiting and completed counts from its daily totals', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService(
          {
            serviceId: 'service-1',
            totalTicketsDisbursed: 10,
            noOfTicketsServed: 2,
            noOfnoShowTickets: 1,
          },
          'General',
        ),
        queueRecordWithService(
          {
            serviceId: 'service-2',
            totalTicketsDisbursed: 1,
            noOfTicketsServed: 1,
            noOfnoShowTickets: 0,
          },
          'Billing',
        ),
      ]);
      prisma.ticket.findMany.mockResolvedValue([
        { serviceId: 'service-1' },
        { serviceId: 'service-2' },
      ]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.queueSnapshot).toEqual([
        {
          serviceName: 'General',
          waitingCount: 7,
          completedCount: 3,
          status: 'active',
        },
        {
          serviceName: 'Billing',
          waitingCount: 0,
          completedCount: 1,
          status: 'Inactive',
        },
      ]);
    });

    it('marks a service with outstanding work active and a drained queue inactive', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService(
          {
            serviceId: 'service-1',
            totalTicketsDisbursed: 5,
            noOfTicketsServed: 2,
            noOfnoShowTickets: 1,
          },
          'Active Service',
        ),
        queueRecordWithService(
          {
            serviceId: 'service-2',
            totalTicketsDisbursed: 3,
            noOfTicketsServed: 2,
            noOfnoShowTickets: 1,
          },
          'Drained Service',
        ),
      ]);
      prisma.ticket.findMany.mockResolvedValue([]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.queueSnapshot.map((item) => item.status)).toEqual([
        'active',
        'Inactive',
      ]);
    });

    it('excludes queue records from other organizations and dates', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([]);

      await service.overallQueueLiveStatus(orgId);

      expect(prisma.queueRecord.findMany).toHaveBeenCalledWith({
        where: { orgId, date: today },
        include: { service: { select: { name: true } } },
      });
    });

    it('keeps overall waiting customers at zero for inconsistent queue totals', async () => {
      prisma.queueRecord.findMany.mockResolvedValue([
        queueRecordWithService({
          serviceId: 'service-1',
          totalTicketsDisbursed: 1,
          noOfTicketsServed: 5,
          noOfnoShowTickets: 5,
        }),
      ]);
      prisma.ticket.findMany.mockResolvedValue([{ serviceId: 'service-1' }]);

      const result = await service.overallQueueLiveStatus(orgId);

      expect(result.stats.waitingCustomers).toBe(0);
      expect(result.queueSnapshot[0]).toMatchObject({
        waitingCount: 0,
        status: 'Inactive',
      });
    });
  });
});
