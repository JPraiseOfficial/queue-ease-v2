import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsInt,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const DAYS_OF_WEEK = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export class CreateServiceDto {
  @ApiProperty({ example: 'General Consultation', minLength: 2 })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({
    example: 'Walk-in consultation with a general practitioner.',
    minLength: 2,
  })
  @IsString()
  @MinLength(2)
  description!: string;

  @ApiProperty({ example: 'GEN' })
  @IsString()
  code!: string;

  @ApiProperty({ example: 'Outpatient' })
  @IsString()
  department!: string;

  @ApiProperty({
    example: 'GEN',
    maxLength: 3,
    description: 'Prefix used when generating ticket numbers.',
  })
  @IsString()
  @MaxLength(3)
  queuePrefix!: string;

  @ApiProperty({
    example: 8,
    minimum: 0,
    description: 'Average service time in minutes.',
  })
  @IsInt()
  @Min(0)
  avgTime!: number;

  @ApiProperty({ example: '120', description: 'Daily ticket capacity.' })
  @IsString()
  dailyCapacity!: string;

  @ApiProperty({ example: '80', description: 'Maximum queue size.' })
  @IsString()
  maxQueueSize!: string;

  @ApiProperty({ example: '09:00', pattern: '^([01]\\d|2[0-3]):([0-5]\\d)$' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  openingTime!: string;

  @ApiProperty({ example: '17:00', pattern: '^([01]\\d|2[0-3]):([0-5]\\d)$' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  closingTime!: string;

  @ApiProperty({
    example: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    type: [String],
    enum: DAYS_OF_WEEK,
  })
  @IsArray()
  @IsIn(DAYS_OF_WEEK, { each: true })
  openingDays!: string[];
}
