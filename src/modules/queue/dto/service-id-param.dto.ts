import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ServiceIdParamDto {
  @ApiProperty({
    example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11',
    format: 'uuid',
    description: 'Service UUID.',
  })
  @IsUUID()
  serviceId!: string;
}
