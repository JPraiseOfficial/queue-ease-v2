import { ApiProperty } from '@nestjs/swagger';

export const DAYS_OF_WEEK_VALUES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export class ServiceResponseDto {
  @ApiProperty({ example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11' })
  id!: string;

  @ApiProperty({ example: 'General Consultation' })
  name!: string;

  @ApiProperty({ example: 'Walk-in consultation with a general practitioner.' })
  description!: string;

  @ApiProperty({ example: 'GEN' })
  code!: string;

  @ApiProperty({ example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f' })
  orgId!: string;

  @ApiProperty({ example: 'Outpatient' })
  department!: string;

  @ApiProperty({
    example: 'GEN',
    description: 'Prefix used when generating ticket numbers.',
  })
  queuePrefix!: string;

  @ApiProperty({
    example: 8,
    description: 'Average service time in minutes.',
  })
  avgTime!: number;

  @ApiProperty({ example: '120' })
  dailyCapacity!: string;

  @ApiProperty({ example: '80' })
  maxQueueSize!: string;

  @ApiProperty({ example: '09:00' })
  openingTime!: string;

  @ApiProperty({ example: '17:00' })
  closingTime!: string;

  @ApiProperty({
    example: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    type: [String],
    enum: DAYS_OF_WEEK_VALUES,
  })
  openingDays!: string[];

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class ServiceEnvelopeDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ type: () => ServiceResponseDto })
  data!: ServiceResponseDto;
}

export class ServiceListEnvelopeDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ type: () => [ServiceResponseDto] })
  data!: ServiceResponseDto[];
}

export class ServiceMutationResponseDto extends ServiceEnvelopeDto {
  @ApiProperty({ example: 'Service created successfully' })
  message!: string;
}
