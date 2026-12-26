import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class GetPendingTicketsDto {
  @ApiProperty({ example: 'Jane Doe', minLength: 1 })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ example: '08012345678', minLength: 1 })
  @IsString()
  @MinLength(1)
  phone!: string;
}
