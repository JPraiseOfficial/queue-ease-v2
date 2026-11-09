import { IsIn, IsOptional, IsString, IsUUID, IsDateString } from 'class-validator';

export class GetPredictionDto {
  @IsDateString()
  timestamp!: string;

  @IsIn(['Standard_9to5', 'Continuous_24_7'])
  facilityModel!: 'Standard_9to5' | 'Continuous_24_7';

  @IsString()
  facilityName!: string;

  @IsOptional()
  @IsString()
  bookingSource = 'Web';

  @IsOptional()
  @IsString()
  phoneNumber?: string;
}

export class CitizenJoinDto extends GetPredictionDto {
  @IsUUID()
  orgId!: string;

  @IsOptional()
  @IsIn(['Web', 'WhatsApp', 'SMS', 'USSD'])
  override bookingSource = 'Web';
}
