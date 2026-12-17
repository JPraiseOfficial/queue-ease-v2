import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateOrganizationDto {
  @ApiProperty({ example: 'QueueEase Clinic', minLength: 2 })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ example: 'hello@queueease.clinic' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '08012345678', minLength: 10 })
  @IsString()
  @MinLength(10)
  phone!: string;

  @ApiProperty({ example: 'Lagos, Nigeria', minLength: 2 })
  @IsString()
  @MinLength(2)
  location!: string;

  @ApiProperty({ example: 'weekdays', enum: ['weekdays', 'always_open'] })
  @IsIn(['weekdays', 'always_open'])
  availability!: 'weekdays' | 'always_open';

  @ApiPropertyOptional({
    example: '09:00',
    nullable: true,
    description: 'Required for weekdays availability.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  openingTime?: string | null;

  @ApiPropertyOptional({
    example: '17:00',
    nullable: true,
    description: 'Required for weekdays availability.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
  closingTime?: string | null;

  @ApiProperty({
    example: 'QCLINIC1',
    maxLength: 8,
    description:
      'Short unique organization code used by customers to join a queue.',
  })
  @IsString()
  @MaxLength(8)
  orgCode!: string;
}
