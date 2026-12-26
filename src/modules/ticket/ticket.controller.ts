import {
  Body,
  Controller,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { CompleteTicketDto } from './dto/complete-ticket.dto.js';
import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { GetPendingTicketsDto } from './dto/get-pending-tickets.dto.js';
import { OrganizationCodeParamDto } from './dto/organization-code-param.dto.js';
import { TicketService } from './ticket.service.js';
import {
  CreatedTicketEnvelopeDto,
  OrganizationServicesEnvelopeDto,
  PendingTicketsEnvelopeDto,
  TicketEnvelopeDto,
} from './dto/ticket-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';
import { Throttle } from '@nestjs/throttler';
import {
  RATE_LIMIT_POLICIES,
  RateLimitTrackers,
} from '../../core/rate-limit/rate-limit.policies.js';

@ApiTags('Tickets')
@Controller('ticket')
export class TicketController {
  constructor(private readonly ticketService: TicketService) {}

  @ApiOperation({
    summary: 'Create a ticket / join a queue',
    description:
      'Creates a ticket for a service, increments the daily queue record, asks the prediction integration for an estimate, and returns the ticket with its queue position.',
  })
  @ApiResponse({
    status: 201,
    description: 'Ticket created successfully.',
    type: CreatedTicketEnvelopeDto,
  })
  @ApiErrorResponses(400, 404, 500, 502)
  @Post('create')
  @Public()
  @HttpCode(201)
  @Throttle(RATE_LIMIT_POLICIES.ticketCreate.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.ticketCreate.trackers)
  async createTicket(@Body() data: CreateTicketDto) {
    return {
      success: true,
      data: await this.ticketService.createTicket(data),
    };
  }

  @ApiOperation({
    summary: 'Look up today’s pending tickets for a customer',
    description:
      'Public lookup that returns today’s pending tickets matching the customer phone number and name, with live queue position and estimated wait time.',
  })
  @ApiResponse({
    status: 200,
    description: 'Pending tickets retrieved successfully.',
    type: PendingTicketsEnvelopeDto,
  })
  @ApiErrorResponses(400, 429, 500)
  @Post('pending')
  @Public()
  @HttpCode(200)
  @Throttle(RATE_LIMIT_POLICIES.pendingTickets.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.pendingTickets.trackers)
  async getTodayPendingTickets(@Body() data: GetPendingTicketsDto) {
    return {
      success: true,
      data: await this.ticketService.getTodayPendingTickets(data),
    };
  }

  @ApiBearerAuth('bearerAuth')
  @ApiOperation({
    summary: 'Serve the next ticket',
    description:
      'Atomically claims the oldest pending ticket for the staff user’s assigned service. Requires STAFF and a service assignment.',
  })
  @ApiResponse({
    status: 201,
    description: 'Next ticket claimed successfully.',
    type: TicketEnvelopeDto,
  })
  @ApiErrorResponses(400, 401, 403, 404)
  @Post('serve-next')
  @Roles(UserRole.STAFF)
  async serveNext(@CurrentUser() user: AuthenticatedUser) {
    return {
      success: true,
      data: await this.ticketService.serveNext(user),
    };
  }

  @ApiBearerAuth('bearerAuth')
  @ApiOperation({
    summary: 'Complete or no-show a ticket',
    description:
      'Marks an ONGOING ticket as completed or noShow, records the time spent, and updates the daily queue record. Requires STAFF and the staff user currently serving the ticket.',
  })
  @ApiResponse({
    status: 201,
    description: 'Ticket completed successfully.',
    type: TicketEnvelopeDto,
  })
  @ApiErrorResponses(400, 401, 403, 404, 422)
  @Post('completed')
  @Roles(UserRole.STAFF)
  async ticketCompleted(
    @CurrentUser() user: AuthenticatedUser,
    @Body() data: CompleteTicketDto,
  ) {
    return {
      success: true,
      data: await this.ticketService.ticketCompleted(user, data),
    };
  }

  @ApiOperation({
    summary: 'Look up organization services by code',
    description:
      'Public lookup used by customers to find an organization and its services from the short organization code.',
  })
  @ApiParam({
    name: 'orgCode',
    required: true,
    type: String,
    description: 'Short organization code (maximum 8 characters).',
    example: 'QCLINIC1',
  })
  @ApiResponse({
    status: 201,
    description: 'Organization and services retrieved successfully.',
    type: OrganizationServicesEnvelopeDto,
  })
  @ApiErrorResponses(400, 404)
  @Post(':orgCode')
  @Public()
  @HttpCode(201)
  @Throttle(RATE_LIMIT_POLICIES.ticketByOrg.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.ticketByOrg.trackers)
  async getOrgServices(@Param() params: OrganizationCodeParamDto) {
    const organization = await this.ticketService.getOrgServices(
      params.orgCode,
    );
    if (organization.services.length === 0) {
      throw new NotFoundException("Organization doesn't have any service");
    }
    return {
      success: true,
      data: organization,
    };
  }
}
