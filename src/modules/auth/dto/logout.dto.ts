import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class LogoutDto {
  @ApiPropertyOptional({
    example: '9f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e',
    description:
      'Refresh token to revoke. If omitted, all active refresh tokens for the user are revoked.',
  })
  @IsString()
  @IsOptional()
  refreshToken?: string;
}
