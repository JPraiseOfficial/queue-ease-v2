import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DAYS_OF_WEEK } from './create-service.dto.js';

export class UpdateServiceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  description?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  queuePrefix?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  avgTime?: number;

  @IsOptional()
  @IsString()
  dailyCapacity?: string;

  @IsOptional()
  @IsString()
  maxQueueSize?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  openingTime?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  closingTime?: string;

  @IsOptional()
  @IsArray()
  @IsIn(DAYS_OF_WEEK, { each: true })
  openingDays?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
