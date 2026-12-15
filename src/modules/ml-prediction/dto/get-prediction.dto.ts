import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export const FACILITY_MODELS = [
  'Standard_9to5',
  'Continuous_24_7',
] as const;

export const BOOKING_SOURCES = ['Web', 'WhatsApp', 'SMS', 'USSD'] as const;

export class GetPredictionDto {
  @ApiProperty({
    example: '2026-01-01T09:00:00.000Z',
    format: 'date-time',
  })
  @IsDateString()
  timestamp!: string;

  @ApiProperty({ example: 'Standard_9to5', enum: FACILITY_MODELS })
  @IsIn(FACILITY_MODELS)
  facilityModel!: (typeof FACILITY_MODELS)[number];

  @ApiProperty({ example: 'QueueEase Clinic' })
  @IsString()
  facilityName!: string;

  @ApiPropertyOptional({ example: 'Web', default: 'Web' })
  @IsOptional()
  @IsString()
  bookingSource = 'Web';

  @ApiPropertyOptional({ example: '08012345678' })
  @IsOptional()
  @IsString()
  phoneNumber?: string;
}

export class CitizenJoinDto extends GetPredictionDto {
  @ApiProperty({
    example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f',
    format: 'uuid',
  })
  @IsUUID()
  orgId!: string;

  @ApiPropertyOptional({
    example: 'Web',
    enum: BOOKING_SOURCES,
    default: 'Web',
  })
  @IsOptional()
  @IsIn(BOOKING_SOURCES)
  override bookingSource = 'Web';
}
