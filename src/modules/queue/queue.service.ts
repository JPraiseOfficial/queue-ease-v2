import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import {
  TERMINAL_TICKET_STATUSES,
  TicketStatus,
} from '../../common/enums/ticket-status.enum.js';

@Injectable()
export class QueueService {
  constructor(private readonly prisma: PrismaService) {}

  async serviceQueueLiveStatus(orgId: string, serviceId: string) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
    });

    if (!service || service.orgId !== orgId) {
      throw new NotFoundException('Service not found!');
    }

    const pendingTickets = await this.prisma.ticket.findMany({
      where: { orgId, serviceId, status: TicketStatus.PENDING },
      orderBy: { createdAt: 'asc' },
      select: { id: true, ticketNo: true, source: true, createdAt: true },
    });
    const ongoingTicket = await this.prisma.ticket.findMany({
      where: { orgId, serviceId, status: TicketStatus.ONGOING },
      orderBy: { createdAt: 'asc' },
      select: { id: true, ticketNo: true, createdAt: true, handledAt: true },
    });
    const completedTickets = await this.prisma.ticket.findMany({
      where: {
        orgId,
        serviceId,
        status: { in: [...TERMINAL_TICKET_STATUSES] },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        ticketNo: true,
        status: true,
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
    const waitedTickets = completedTickets.filter(
      (ticket) =>
        ticket.status === TicketStatus.COMPLETED && ticket.waitTime != null,
    );
    const avgWaitTimeInMins =
      waitedTickets.length === 0
        ? 0
        : Math.round(
            waitedTickets.reduce(
              (total, ticket) => total + (ticket.waitTime ?? 0),
              0,
            ) / waitedTickets.length,
          );
    const queueMetrics = {
      orgId,
      serviceId,
      date,
      totalTicketsDisbursed: queueStatus?.totalTicketsDisbursed ?? 0,
      noOfTicketsServed: queueStatus?.noOfTicketsServed ?? 0,
      noOfnoShowTickets: queueStatus?.noOfnoShowTickets ?? 0,
      totalInQueue,
      peopleWaiting: Math.max(0, totalInQueue - ongoingTicket.length),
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

    const ongoingTickets =
      queueStatus.length === 0
        ? []
        : await this.prisma.ticket.findMany({
            where: {
              orgId,
              status: TicketStatus.ONGOING,
              serviceId: { in: queueStatus.map((record) => record.serviceId) },
            },
            select: { serviceId: true },
          });
    const ongoingByService = new Map<string, number>();
    for (const ticket of ongoingTickets) {
      ongoingByService.set(
        ticket.serviceId,
        (ongoingByService.get(ticket.serviceId) ?? 0) + 1,
      );
    }

    const queueSnapshot = queueStatus.map((record) => {
      const completedCount =
        record.noOfTicketsServed + record.noOfnoShowTickets;
      const waitingCount = Math.max(
        0,
        record.totalTicketsDisbursed - completedCount,
      );
      return {
        serviceName: record.service.name,
        waitingCount,
        completedCount,
        status: waitingCount > 0 ? 'active' : 'Inactive',
      };
    });

    return {
      stats: {
        activeQueue: queueStatus.length,
        completedToday: queueStatus.reduce(
          (total, record) => total + record.noOfTicketsServed,
          0,
        ),
        waitingCustomers: queueStatus.reduce((total, record) => {
          const ongoing = ongoingByService.get(record.serviceId) ?? 0;
          const waiting = Math.max(
            0,
            record.totalTicketsDisbursed -
              record.noOfTicketsServed -
              record.noOfnoShowTickets -
              ongoing,
          );
          return total + waiting;
        }, 0),
      },
      queueSnapshot,
    };
  }
}
