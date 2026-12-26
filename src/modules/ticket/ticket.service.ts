import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { MlPredictionService } from '../ml-prediction/ml-prediction.service.js';
import { CompleteTicketDto } from './dto/complete-ticket.dto.js';
import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { GetPendingTicketsDto } from './dto/get-pending-tickets.dto.js';
import { TicketStatus } from '../../common/enums/ticket-status.enum.js';
import type {
  PendingTicketRow,
  PendingTicketSummary,
} from './ticket.interface.js';

@Injectable()
export class TicketService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly predictionService: MlPredictionService,
  ) {}

  async getOrgServices(orgCode: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { orgCode },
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

    if (!organization)
      throw new NotFoundException("Organization doesn't exist");
    return organization;
  }

  getServicesForOrganization(orgId: string) {
    return this.prisma.service.findMany({
      where: { orgId },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async createTicket(data: CreateTicketDto) {
    const source = data.source ?? 'web';
    const service = await this.prisma.service.findUnique({
      where: { id: data.serviceId, orgId: data.orgId },
      include: { organization: { select: { name: true, availability: true } } },
    });
    if (!service) {
      throw new NotFoundException('Service not found for this organization');
    }

    const prediction = await this.predictionService.processQueuePrediction(
      data.orgId,
      {
        timestamp: new Date().toISOString(),
        facilityModel:
          service.organization.availability === 'always_open'
            ? 'Continuous_24_7'
            : 'Standard_9to5',
        facilityName: service.organization.name,
        bookingSource: source,
        phoneNumber: data.phone,
      },
    );
    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);

    const result = await this.prisma.$transaction(async (transaction) => {
      const queueStatus = await transaction.queueRecord.upsert({
        where: {
          orgId_serviceId_date: {
            orgId: data.orgId,
            serviceId: data.serviceId,
            date,
          },
        },
        update: { totalTicketsDisbursed: { increment: 1 } },
        create: {
          orgId: data.orgId,
          serviceId: data.serviceId,
          date,
          totalTicketsDisbursed: 1,
        },
      });

      const ticketNo = `${service.queuePrefix}-${queueStatus.totalTicketsDisbursed
        .toString()
        .padStart(3, '0')}`;
      const ticket = await transaction.ticket.create({
        data: {
          name: data.name,
          phone: data.phone,
          orgId: data.orgId,
          serviceId: data.serviceId,
          source,
          ticketNo,
          status: TicketStatus.PENDING,
        },
      });
      return { queueStatus, ticket };
    });

    const peopleInLine =
      result.queueStatus.totalTicketsDisbursed -
      result.queueStatus.noOfTicketsServed -
      result.queueStatus.noOfnoShowTickets -
      1;
    return {
      ...result.ticket,
      peopleInLine,
      estimatedWaitTIme:
        'estimatedWaitRawMinutes' in prediction &&
        prediction.estimatedWaitRawMinutes
          ? prediction.estimatedWaitRawMinutes
          : service.avgTime * peopleInLine,
    };
  }

  async getTodayPendingTickets(
    data: GetPendingTicketsDto,
  ): Promise<PendingTicketSummary[]> {
    const phone = data.phone.trim();
    const name = data.name.trim();
    const now = new Date();

    const tickets = await this.prisma.ticket.findMany({
      where: {
        phone,
        name: { equals: name, mode: 'insensitive' as const },
        status: TicketStatus.PENDING,
        createdAt: {
          gte: this.startOfUtcDay(now),
          lt: this.startOfNextUtcDay(now),
        },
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

    return Promise.all(
      tickets.map(async (ticket: PendingTicketRow) => {
        const peopleInLine = await this.prisma.ticket.count({
          where: {
            orgId: ticket.orgId,
            serviceId: ticket.serviceId,
            status: TicketStatus.PENDING,
            createdAt: {
              gte: this.startOfUtcDay(ticket.createdAt),
              lt: ticket.createdAt,
            },
          },
        });

        return {
          organization: ticket.organization.name,
          service: ticket.service.name,
          ticketNo: ticket.ticketNo,
          status: ticket.status,
          createdAt: ticket.createdAt,
          peopleInLine,
          estimatedWaitTime: peopleInLine * ticket.service.avgTime,
        };
      }),
    );
  }

  private startOfUtcDay(date: Date): Date {
    const day = new Date(date);
    day.setUTCHours(0, 0, 0, 0);
    return day;
  }

  private startOfNextUtcDay(date: Date): Date {
    const day = this.startOfUtcDay(date);
    day.setUTCDate(day.getUTCDate() + 1);
    return day;
  }

  async serveNext(user: AuthenticatedUser) {
    if (!user.serviceId) throw new BadRequestException('Invalid Service Id');

    return this.prisma.$transaction(async (transaction) => {
      // Keep claiming until an atomic conditional update succeeds. This makes
      // two concurrent Staff users pick different pending tickets instead of
      // both updating the same row.
      for (;;) {
        const ticket = await transaction.ticket.findFirst({
          where: {
            orgId: user.orgId,
            serviceId: user.serviceId!,
            status: TicketStatus.PENDING,
          },
          orderBy: [{ createdAt: 'asc' }, { ticketNo: 'asc' }],
        });
        if (!ticket) {
          throw new NotFoundException('No pending tickets found in the queue.');
        }

        const handledAt = new Date();
        const waitTime = Math.max(
          0,
          Math.floor(
            (handledAt.getTime() - ticket.createdAt.getTime()) / (1000 * 60),
          ),
        );
        const claimed = await transaction.ticket.updateMany({
          where: { id: ticket.id, status: TicketStatus.PENDING },
          data: {
            status: TicketStatus.ONGOING,
            handledByUser: user.id,
            handledAt,
            waitTime,
          },
        });

        if (claimed.count === 1) {
          return transaction.ticket.findUniqueOrThrow({
            where: { id: ticket.id },
          });
        }
      }
    });
  }

  async ticketCompleted(user: AuthenticatedUser, data: CompleteTicketDto) {
    if (!user.serviceId) throw new BadRequestException('Invalid Service Id');

    return this.prisma.$transaction(async (transaction) => {
      const ticket = await transaction.ticket.findUnique({
        where: { id: data.ticketId },
      });
      if (
        !ticket ||
        ticket.orgId !== user.orgId ||
        ticket.serviceId !== user.serviceId
      ) {
        throw new NotFoundException('Ticket not found');
      }
      if (ticket.status !== TicketStatus.ONGOING) {
        throw new UnprocessableEntityException(
          'Ticket must be in ONGOING status to be completed.',
        );
      }
      if (ticket.handledByUser !== user.id) {
        throw new UnprocessableEntityException(
          'You are not currently serving this ticket.',
        );
      }
      if (!ticket.handledAt) {
        throw new UnprocessableEntityException(
          'Ticket does not have a recorded handling time.',
        );
      }

      const completedAt = new Date();
      const timeSpent = Math.max(
        0,
        Math.floor(
          (completedAt.getTime() - ticket.handledAt.getTime()) / 1000 / 60,
        ),
      );
      const transition = await transaction.ticket.updateMany({
        where: {
          id: data.ticketId,
          status: TicketStatus.ONGOING,
          handledByUser: user.id,
        },
        data: { status: data.status, completedAt, timeSpent },
      });
      if (transition.count !== 1) {
        throw new UnprocessableEntityException(
          'Ticket must be in ONGOING status to be completed.',
        );
      }

      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      await transaction.queueRecord.update({
        where: {
          orgId_serviceId_date: {
            orgId: user.orgId,
            serviceId: user.serviceId!,
            date,
          },
        },
        data:
          data.status === TicketStatus.COMPLETED
            ? { noOfTicketsServed: { increment: 1 } }
            : { noOfnoShowTickets: { increment: 1 } },
      });

      return transaction.ticket.findUniqueOrThrow({
        where: { id: data.ticketId },
      });
    });
  }
}
