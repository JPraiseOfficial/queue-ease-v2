import { IsIn, IsUUID } from 'class-validator';

export class CompleteTicketDto {
  @IsUUID()
  ticketId!: string;

  @IsIn(['completed', 'noShow'])
  status!: 'completed' | 'noShow';
}
