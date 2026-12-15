import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import {
  TERMINAL_TICKET_STATUSES,
  type TerminalTicketStatus,
} from '../../../common/enums/ticket-status.enum.js';

export class CompleteTicketDto {
  @ApiProperty({
    example: '2c3d4e5f-6a7b-8c9d-0e1f-2a3b4c5d6e7f',
    format: 'uuid',
  })
  @IsUUID()
  ticketId!: string;

  @ApiProperty({
    example: 'completed',
    enum: TERMINAL_TICKET_STATUSES,
    description: 'Use completed when served, or noShow when the customer did not appear.',
  })
  @IsIn(TERMINAL_TICKET_STATUSES)
  status!: TerminalTicketStatus;
}
