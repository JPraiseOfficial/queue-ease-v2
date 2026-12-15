import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class OrganizationResponseDto {
  @ApiProperty({ example: 'c0a8012e-1f6c-4c3e-9a0f-6d6f6f6f6f6f' })
  id!: string;

  @ApiProperty({ example: 'QueueEase Clinic' })
  name!: string;

  @ApiProperty({ example: 'hello@queueease.clinic' })
  email!: string;

  @ApiProperty({ example: '08012345678' })
  phone!: string;

  @ApiProperty({ example: 'Lagos, Nigeria' })
  location!: string;

  @ApiProperty({ example: 'weekdays', enum: ['weekdays', 'always_open'] })
  availability!: string;

  @ApiPropertyOptional({
    example: '09:00',
    nullable: true,
    description: 'Opening time in HH:MM format. Null for always-open organizations.',
  })
  openingTime?: string | null;

  @ApiPropertyOptional({
    example: '17:00',
    nullable: true,
    description: 'Closing time in HH:MM format. Null for always-open organizations.',
  })
  closingTime?: string | null;

  @ApiProperty({ example: 'QCLINIC1' })
  orgCode!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ example: '2026-01-01T09:00:00.000Z', format: 'date-time' })
  updatedAt!: string;
}

export class OrganizationEnvelopeDto {
  @ApiProperty({ example: 'success', enum: ['success'] })
  status!: 'success';

  @ApiProperty({ type: () => OrganizationResponseDto })
  data!: OrganizationResponseDto;
}

export class OrganizationMutationResponseDto extends OrganizationEnvelopeDto {
  @ApiProperty({ example: 'Organization updated successfully' })
  message!: string;
}
