import { Type } from 'class-transformer';
import { IsDefined, ValidateNested } from 'class-validator';
import { CreateOrganizationDto } from '../../organization/dto/create-organization.dto.js';
import { BaseUserDto } from '../../user/dto/create-user.dto.js';

export class SignupDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => BaseUserDto)
  user!: BaseUserDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => CreateOrganizationDto)
  organization!: CreateOrganizationDto;
}
