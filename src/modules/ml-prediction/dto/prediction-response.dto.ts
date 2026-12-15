import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PredictionDataResponseDto {
  @ApiPropertyOptional({
    example: 42,
    description: 'Live queue booking identifier returned by the ML integration.',
  })
  ticketNumber?: number;

  @ApiPropertyOptional({ example: 4 })
  predictedPeopleInLine?: number;

  @ApiPropertyOptional({ example: 32 })
  estimatedWaitRawMinutes?: number;

  @ApiPropertyOptional({
    example: 'Error getting predictions',
    description: 'Present when the upstream ML engine could not produce a prediction.',
  })
  error?: string;
}

export class PredictionResponseDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ example: 'Queue prediction generated successfully' })
  message!: string;

  @ApiProperty({ type: () => PredictionDataResponseDto })
  data!: PredictionDataResponseDto;
}
