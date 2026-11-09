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
    if (organization.services.length === 0) {
      throw new NotFoundException("Organization doesn't have any service");
    }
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
        bookingSource: data.source,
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
          source: data.source,
          ticketNo,
          status: 'pending',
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

  async serveNext(staff: AuthenticatedUser) {
    if (!staff.serviceId) throw new BadRequestException('Invalid Service Id');
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        orgId: staff.orgId,
        serviceId: staff.serviceId,
        status: 'pending',
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!ticket) {
      throw new NotFoundException('No pending tickets found in the queue.');
    }

    const waitTime = Math.floor(
      (Date.now() - ticket.createdAt.getTime()) / (1000 * 60),
    );
    return this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        status: 'ongoing',
        handledByStaff: staff.id,
        handledAt: new Date(),
        waitTime,
      },
    });
  }

  async ticketCompleted(staff: AuthenticatedUser, data: CompleteTicketDto) {
    if (!staff.serviceId) throw new BadRequestException('Invalid Service Id');
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: data.ticketId },
    });
    if (
      !ticket ||
      ticket.orgId !== staff.orgId ||
      ticket.serviceId !== staff.serviceId
    ) {
      throw new NotFoundException('Ticket not found');
    }
    if (ticket.status !== 'ongoing') {
      throw new UnprocessableEntityException(
        'Ticket must be in ONGOING status to be completed.',
      );
    }
    if (ticket.handledByStaff !== staff.id) {
      throw new UnprocessableEntityException(
        'You are not currently serving this ticket.',
      );
    }

    const timeSpent = Math.floor(
      (Date.now() - ticket.handledAt!.getTime()) / 1000 / 60,
    );
    const updatedTicket = await this.prisma.ticket.update({
      where: { id: data.ticketId },
      data: { status: data.status, completedAt: new Date(), timeSpent },
    });

    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    await this.prisma.queueRecord.update({
      where: {
        orgId_serviceId_date: {
          orgId: staff.orgId,
          serviceId: staff.serviceId,
          date,
        },
      },
      data:
        data.status === 'completed'
          ? { noOfTicketsServed: { increment: 1 } }
          : { noOfnoShowTickets: { increment: 1 } },
    });
    return updatedTicket;
  }
}
