import { ApiProperty } from '@nestjs/swagger';

export class ServiceSummaryResponseDto {
  @ApiProperty({ example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11' })
  id!: string;

  @ApiProperty({ example: 'General Consultation' })
  name!: string;
}
