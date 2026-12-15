import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, MinLength } from 'class-validator';

export const TICKET_SOURCE_VALUES = [
  'web',
  'whatsApp',
  'sms',
  'ussd',
] as const;

export class CreateTicketDto {
  @ApiProperty({ example: 'Jane Doe', minLength: 1 })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ example: '08012345678', minLength: 1 })
  @IsString()
  @MinLength(1)
  phone!: string;

  @ApiProperty({
    example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f',
    format: 'uuid',
  })
  @IsUUID()
  orgId!: string;

  @ApiProperty({
    example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11',
    format: 'uuid',
  })
  @IsUUID()
  serviceId!: string;

  @ApiProperty({
    example: 'web',
    enum: TICKET_SOURCE_VALUES,
    default: 'web',
  })
  @IsIn(TICKET_SOURCE_VALUES)
  source: (typeof TICKET_SOURCE_VALUES)[number] = 'web';
}
