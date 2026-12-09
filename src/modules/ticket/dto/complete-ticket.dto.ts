import { IsIn, IsUUID } from 'class-validator';
import {
  TERMINAL_TICKET_STATUSES,
  type TerminalTicketStatus,
} from '../../../common/enums/ticket-status.enum.js';

export class CompleteTicketDto {
  @IsUUID()
  ticketId!: string;

  @IsIn(TERMINAL_TICKET_STATUSES)
  status!: TerminalTicketStatus;
}
