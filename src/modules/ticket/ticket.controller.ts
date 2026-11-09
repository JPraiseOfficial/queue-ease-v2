import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request.js';
import { CompleteTicketDto } from './dto/complete-ticket.dto.js';
import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { OrganizationCodeParamDto } from './dto/organization-code-param.dto.js';
import { TicketService } from './ticket.service.js';

@Controller('ticket')
export class TicketController {
  constructor(private readonly ticketService: TicketService) {}

  @Post('create')
  @HttpCode(201)
  async createTicket(@Body() data: CreateTicketDto) {
    return {
      success: true,
      data: await this.ticketService.createTicket(data),
    };
  }

  @Post('serve-next')
  async serveNext(@Req() request: AuthenticatedRequest) {
    return {
      success: true,
      data: await this.ticketService.serveNext(request.user),
    };
  }

  @Post('completed')
  async ticketCompleted(
    @Req() request: AuthenticatedRequest,
    @Body() data: CompleteTicketDto,
  ) {
    return {
      success: true,
      data: await this.ticketService.ticketCompleted(request.user, data),
    };
  }

  @Post(':orgCode')
  @HttpCode(201)
  async getOrgServices(@Param() params: OrganizationCodeParamDto) {
    return {
      success: true,
      data: await this.ticketService.getOrgServices(params.orgCode),
    };
  }
}
