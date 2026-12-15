import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class QueueMetricsResponseDto {
  @ApiProperty({ example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f' })
  orgId!: string;

  @ApiProperty({ example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11' })
  serviceId!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  date!: string;

  @ApiProperty({ example: 25 })
  totalTicketsDisbursed!: number;

  @ApiProperty({ example: 12 })
  noOfTicketsServed!: number;

  @ApiProperty({ example: 2 })
  noOfnoShowTickets!: number;

  @ApiProperty({ example: 11 })
  totalInQueue!: number;

  @ApiProperty({ example: 10 })
  peopleWaiting!: number;

  @ApiProperty({ example: 7 })
  avgWaitTimeInMins!: number;
}

export class PendingTicketResponseDto {
  @ApiProperty({ example: '2c3d4e5f-6a7b-8c9d-0e1f-2a3b4c5d6e7f' })
  id!: string;

  @ApiProperty({ example: 'GEN-003' })
  ticketNo!: string;

  @ApiProperty({ example: 'web', enum: ['web', 'whatsApp', 'sms', 'ussd'] })
  source!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;
}

export class OngoingTicketResponseDto {
  @ApiProperty({ example: '2c3d4e5f-6a7b-8c9d-0e1f-2a3b4c5d6e7f' })
  id!: string;

  @ApiProperty({ example: 'GEN-002' })
  ticketNo!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({
    example: '2026-01-01T09:05:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  handledAt?: string | null;
}

export class CompletedTicketResponseDto {
  @ApiProperty({ example: '2c3d4e5f-6a7b-8c9d-0e1f-2a3b4c5d6e7f' })
  id!: string;

  @ApiProperty({ example: 'GEN-001' })
  ticketNo!: string;

  @ApiProperty({ example: 'completed', enum: ['completed', 'noShow'] })
  status!: string;

  @ApiPropertyOptional({ example: 6, nullable: true })
  waitTime?: number | null;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({
    example: '2026-01-01T09:15:00.000Z',
    format: 'date-time',
    nullable: true,
  })
  completedAt?: string | null;
}

export class ServiceQueueStatusResponseDto {
  @ApiProperty({ type: () => QueueMetricsResponseDto })
  queueMetrics!: QueueMetricsResponseDto;

  @ApiProperty({ type: () => [PendingTicketResponseDto] })
  pendingTickets!: PendingTicketResponseDto[];

  @ApiProperty({
    type: () => [OngoingTicketResponseDto],
    description:
      'Tickets currently being served for this service. The response field name is ongoingTicket (singular) in the current API.',
  })
  ongoingTicket!: OngoingTicketResponseDto[];

  @ApiProperty({ type: () => [CompletedTicketResponseDto] })
  completedTickets!: CompletedTicketResponseDto[];
}

export class QueueSnapshotResponseDto {
  @ApiProperty({ example: 'General Consultation' })
  serviceName!: string;

  @ApiProperty({ example: 8 })
  waitingCount!: number;

  @ApiProperty({ example: 4 })
  completedCount!: number;

  @ApiProperty({ example: 'active', enum: ['active', 'Inactive'] })
  status!: string;
}

export class QueueStatsResponseDto {
  @ApiProperty({ example: 3 })
  activeQueue!: number;

  @ApiProperty({ example: 18 })
  completedToday!: number;

  @ApiProperty({ example: 11 })
  waitingCustomers!: number;
}

export class OverallQueueStatusResponseDto {
  @ApiProperty({ type: () => QueueStatsResponseDto })
  stats!: QueueStatsResponseDto;

  @ApiProperty({ type: () => [QueueSnapshotResponseDto] })
  queueSnapshot!: QueueSnapshotResponseDto[];
}

export class ServiceQueueStatusEnvelopeDto {
  @ApiProperty({ example: true, enum: [true] })
  success!: true;

  @ApiProperty({ type: () => ServiceQueueStatusResponseDto })
  data!: ServiceQueueStatusResponseDto;
}

export class OverallQueueStatusEnvelopeDto {
  @ApiProperty({ example: true, enum: [true] })
  success!: true;

  @ApiProperty({ type: () => OverallQueueStatusResponseDto })
  data!: OverallQueueStatusResponseDto;
}
