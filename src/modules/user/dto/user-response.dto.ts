import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ServiceSummaryResponseDto } from '../../../core/swagger/dto/service-summary-response.dto.js';

export class UserResponseDto {
  @ApiProperty({ example: '7d1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8' })
  id!: string;

  @ApiProperty({ example: 'Jane Doe' })
  name!: string;

  @ApiProperty({ example: 'jane@queueease.clinic' })
  email!: string;

  @ApiProperty({ example: '08012345678' })
  phone!: string;

  @ApiProperty({ example: 'MANAGER', enum: ['MANAGER', 'ADMIN', 'STAFF'] })
  role!: string;

  @ApiProperty({ example: false })
  isVerified!: boolean;

  @ApiProperty({ example: true })
  isEmailVerified!: boolean;

  @ApiProperty({ example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f' })
  orgId!: string;

  @ApiPropertyOptional({
    example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11',
    nullable: true,
    description:
      'Assigned service for STAFF users; null for managers and admins.',
  })
  serviceId?: string | null;

  @ApiPropertyOptional({
    type: () => ServiceSummaryResponseDto,
    nullable: true,
  })
  service?: ServiceSummaryResponseDto | null;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class UserEnvelopeDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ type: () => UserResponseDto })
  data!: UserResponseDto;
}

export class UserListEnvelopeDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ type: () => [UserResponseDto] })
  data!: UserResponseDto[];
}

export class UserUpdateResponseDto extends UserEnvelopeDto {
  @ApiProperty({ example: 'User updated successfully' })
  message!: string;
}
