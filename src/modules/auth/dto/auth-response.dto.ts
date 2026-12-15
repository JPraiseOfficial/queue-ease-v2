import { ApiProperty } from '@nestjs/swagger';
import { OrganizationResponseDto } from '../../organization/dto/organization-response.dto.js';
import { UserResponseDto } from '../../user/dto/user-response.dto.js';

export class AuthUserWithOrganizationResponseDto extends UserResponseDto {
  @ApiProperty({ type: () => OrganizationResponseDto })
  organization!: OrganizationResponseDto;
}

export class SignupResponseDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ example: 'User created successfully' })
  message!: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  token!: string;

  @ApiProperty({ example: '9f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e' })
  refreshToken!: string;

  @ApiProperty({ type: () => UserResponseDto })
  user!: UserResponseDto;

  @ApiProperty({ type: () => OrganizationResponseDto })
  organization!: OrganizationResponseDto;
}

export class LoginResponseDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ example: 'User Logged in successfully' })
  message!: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  token!: string;

  @ApiProperty({ example: '9f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e' })
  refreshToken!: string;

  @ApiProperty({ type: () => AuthUserWithOrganizationResponseDto })
  user!: AuthUserWithOrganizationResponseDto;
}

export class RefreshResponseDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ example: 'Token refreshed successfully' })
  message!: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  token!: string;

  @ApiProperty({ example: '9f1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e' })
  refreshToken!: string;
}
