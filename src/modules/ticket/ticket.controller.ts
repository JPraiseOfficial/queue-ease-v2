import {
  Body,
  Controller,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { CompleteTicketDto } from './dto/complete-ticket.dto.js';
import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { OrganizationCodeParamDto } from './dto/organization-code-param.dto.js';
import { TicketService } from './ticket.service.js';

@Controller('ticket')
export class TicketController {
  constructor(private readonly ticketService: TicketService) {}

  @Post('create')
  @Public()
  @HttpCode(201)
  async createTicket(@Body() data: CreateTicketDto) {
    return {
      success: true,
      data: await this.ticketService.createTicket(data),
    };
  }

  @Post('serve-next')
  @Roles(UserRole.STAFF)
  async serveNext(@CurrentUser() user: AuthenticatedUser) {
    return {
      success: true,
      data: await this.ticketService.serveNext(user),
    };
  }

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

  @Post(':orgCode')
  @Public()
  @HttpCode(201)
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
