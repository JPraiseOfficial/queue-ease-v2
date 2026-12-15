import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ example: '9f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e' })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
