import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';

@Injectable()
export class QueueService {
  constructor(private readonly prisma: PrismaService) {}

  async serviceQueueLiveStatus(orgId: string, serviceId: string) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
    });

    if (!service || service.orgId !== orgId) {
      throw new NotFoundException('Service not found for this organization');
    }

    const pendingTickets = await this.prisma.ticket.findMany({
      where: { orgId, serviceId, status: 'pending' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, ticketNo: true, source: true, createdAt: true },
    });
    const ongoingTicket = await this.prisma.ticket.findMany({
      where: { orgId, serviceId, status: 'ongoing' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, ticketNo: true, createdAt: true, handledAt: true },
    });
    const completedTickets = await this.prisma.ticket.findMany({
      where: { orgId, serviceId, status: { in: ['completed', 'noShow'] } },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        ticketNo: true,
        waitTime: true,
        createdAt: true,
        completedAt: true,
      },
    });

    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    const queueStatus = await this.prisma.queueRecord.findUnique({
      where: { orgId_serviceId_date: { orgId, serviceId, date } },
    });

    const totalInQueue = queueStatus
      ? queueStatus.totalTicketsDisbursed -
        queueStatus.noOfTicketsServed -
        queueStatus.noOfnoShowTickets
      : 0;
    const avgWaitTimeInMins =
      completedTickets.length === 0
        ? 0
        : Math.round(
            completedTickets.reduce(
              (total, ticket) => total + (ticket.waitTime ?? 0),
              0,
            ) / completedTickets.length,
          );
    const queueMetrics = {
      orgId,
      serviceId,
      date,
      totalTicketsDisbursed: queueStatus?.totalTicketsDisbursed ?? 0,
      noOfTicketsServed: queueStatus?.noOfTicketsServed ?? 0,
      noOfnoShowTickets: queueStatus?.noOfnoShowTickets ?? 0,
      totalInQueue,
      peopleWaiting: totalInQueue - ongoingTicket.length,
      avgWaitTimeInMins,
    };

    return { queueMetrics, pendingTickets, ongoingTicket, completedTickets };
  }

  async overallQueueLiveStatus(orgId: string) {
    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    const queueStatus = await this.prisma.queueRecord.findMany({
      where: { orgId, date },
      include: { service: { select: { name: true } } },
    });
    const queueSnapshot = queueStatus.map((record) => {
      const completedCount =
        record.noOfTicketsServed + record.noOfnoShowTickets;
      const waitingCount = record.totalTicketsDisbursed - completedCount;
      return {
        serviceName: record.service.name,
        waitingCount,
        completedCount,
        status: waitingCount !== 0 ? 'active' : 'Inactive',
      };
    });

    return {
      stats: {
        activeQueue: queueStatus.length,
        completedToday: queueStatus.reduce(
          (total, record) => total + record.noOfTicketsServed,
          0,
        ),
        waitingCustomers: queueSnapshot.reduce(
          (total, record) => total + record.waitingCount,
          0,
        ),
      },
      queueSnapshot,
    };
  }
}
