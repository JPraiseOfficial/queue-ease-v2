import { IsIn, IsString, IsUUID, MinLength } from 'class-validator';

export class CreateTicketDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  phone!: string;

  @IsUUID()
  orgId!: string;

  @IsUUID()
  serviceId!: string;

  @IsIn(['web', 'whatsApp', 'sms', 'ussd'])
  source: 'web' | 'whatsApp' | 'sms' | 'ussd' = 'web';
}
