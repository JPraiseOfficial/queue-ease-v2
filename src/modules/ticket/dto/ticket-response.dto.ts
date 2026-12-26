import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ServiceSummaryResponseDto } from '../../../core/swagger/dto/service-summary-response.dto.js';

export const TICKET_STATUS_VALUES = [
  'pending',
  'ongoing',
  'completed',
  'noShow',
] as const;

export class TicketResponseDto {
  @ApiProperty({ example: '2c3d4e5f-6a7b-8c9d-0e1f-2a3b4c5d6e7f' })
  id!: string;

  @ApiProperty({ example: 'Jane Doe' })
  name!: string;

  @ApiProperty({ example: '08012345678' })
  phone!: string;

  @ApiProperty({ example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f' })
  orgId!: string;

  @ApiProperty({ example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11' })
  serviceId!: string;

  @ApiProperty({ example: 'web', enum: ['web', 'whatsApp', 'sms', 'ussd'] })
  source!: string;

  @ApiProperty({ example: 'GEN-001' })
  ticketNo!: string;

  @ApiProperty({ example: 'pending', enum: TICKET_STATUS_VALUES })
  status!: string;

  @ApiPropertyOptional({
    example: '7d1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8',
    nullable: true,
    description: 'Staff user currently or previously handling the ticket.',
  })
  handledByUser?: string | null;

  @ApiPropertyOptional({
    example: '2026-01-01T09:05:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  handledAt?: string | null;

  @ApiPropertyOptional({
    example: '2026-01-01T09:15:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  completedAt?: string | null;

  @ApiPropertyOptional({
    example: 5,
    nullable: true,
    description: 'Minutes spent waiting before being served.',
  })
  waitTime?: number | null;

  @ApiPropertyOptional({
    example: 10,
    nullable: true,
    description: 'Minutes spent being served.',
  })
  timeSpent?: number | null;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T09:15:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class CreatedTicketResponseDto extends TicketResponseDto {
  @ApiProperty({
    example: 3,
    description: 'Number of people ahead of this ticket in the queue.',
  })
  peopleInLine!: number;

  @ApiProperty({
    example: 24,
    description:
      'Estimated wait in minutes. The response field name is spelled estimatedWaitTIme in the current API.',
  })
  estimatedWaitTIme!: number;
}

export class OrganizationServicesResponseDto {
  @ApiProperty({ example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f' })
  id!: string;

  @ApiProperty({ example: 'QueueEase Clinic' })
  name!: string;

  @ApiProperty({ example: 'QCLINIC1' })
  orgCode!: string;

  @ApiProperty({ example: 'Lagos, Nigeria' })
  location!: string;

  @ApiProperty({ type: () => [ServiceSummaryResponseDto] })
  services!: ServiceSummaryResponseDto[];
}

export class TicketEnvelopeDto {
  @ApiProperty({ example: true, enum: [true] })
  success!: true;

  @ApiProperty({ type: () => TicketResponseDto })
  data!: TicketResponseDto;
}

export class CreatedTicketEnvelopeDto {
  @ApiProperty({ example: true, enum: [true] })
  success!: true;

  @ApiProperty({ type: () => CreatedTicketResponseDto })
  data!: CreatedTicketResponseDto;
}

export class PendingTicketResponseDto {
  @ApiProperty({ example: 'QueueEase Clinic' })
  organization!: string;

  @ApiProperty({ example: 'General Consultation' })
  service!: string;

  @ApiProperty({ example: 'GEN-003' })
  ticketNo!: string;

  @ApiProperty({ example: 'pending', enum: TICKET_STATUS_VALUES })
  status!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    example: 2,
    description:
      'Number of pending tickets ahead in the same organization and service on the same UTC day.',
  })
  peopleInLine!: number;

  @ApiProperty({
    example: 10,
    description:
      'Estimated wait in minutes (peopleInLine × service average time).',
  })
  estimatedWaitTime!: number;
}

export class PendingTicketsEnvelopeDto {
  @ApiProperty({ example: true, enum: [true] })
  success!: true;

  @ApiProperty({ type: () => [PendingTicketResponseDto] })
  data!: PendingTicketResponseDto[];
}

export class OrganizationServicesEnvelopeDto {
  @ApiProperty({ example: true, enum: [true] })
  success!: true;

  @ApiProperty({ type: () => OrganizationServicesResponseDto })
  data!: OrganizationServicesResponseDto;
}
