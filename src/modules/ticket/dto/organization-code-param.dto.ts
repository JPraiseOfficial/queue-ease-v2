import { MaxLength } from 'class-validator';

export class OrganizationCodeParamDto {
  @MaxLength(8)
  orgCode!: string;
}
