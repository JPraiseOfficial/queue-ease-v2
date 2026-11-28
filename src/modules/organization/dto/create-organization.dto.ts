import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(10)
  phone!: string;

  @IsString()
  @MinLength(2)
  location!: string;

  @IsIn(['weekdays', 'always_open'])
  availability!: 'weekdays' | 'always_open';

  @IsOptional()
  @IsString()
  openingTime?: string | null;

  @IsOptional()
  @IsString()
  closingTime?: string | null;

  @IsString()
  @MaxLength(8)
  orgCode!: string;
}
