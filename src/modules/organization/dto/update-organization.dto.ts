import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  location?: string;

  @IsOptional()
  @IsIn(['weekdays', 'always_open'])
  availability?: string;

  @IsOptional()
  @IsString()
  openingTime?: string | null;

  @IsOptional()
  @IsString()
  closingTime?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  orgCode?: string;
}
