import { ApiProperty } from '@nestjs/swagger';
import { MaxLength } from 'class-validator';

export class OrganizationCodeParamDto {
  @ApiProperty({
    example: 'QCLINIC1',
    maxLength: 8,
    description: 'Organization code used by customers to find services.',
  })
  @MaxLength(8)
  orgCode!: string;
}
