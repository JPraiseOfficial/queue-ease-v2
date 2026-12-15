import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateServiceDto } from './create-service.dto.js';

export class UpdateServiceDto extends PartialType(CreateServiceDto) {
  @ApiPropertyOptional({
    example: true,
    description: 'Whether the service is currently accepting tickets.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
