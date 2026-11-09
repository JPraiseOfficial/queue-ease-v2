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
  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(2)
  description!: string;

  @IsString()
  code!: string;

  @IsString()
  department!: string;

  @IsString()
  @MaxLength(3)
  queuePrefix!: string;

  @IsInt()
  @Min(0)
  avgTime!: number;

  @IsString()
  dailyCapacity!: string;

  @IsString()
  maxQueueSize!: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  openingTime!: string;

  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  closingTime!: string;

  @IsArray()
  @IsIn(DAYS_OF_WEEK, { each: true })
  openingDays!: string[];
}
