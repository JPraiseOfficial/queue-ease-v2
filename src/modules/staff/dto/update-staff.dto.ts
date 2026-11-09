import { PartialType, OmitType } from '@nestjs/mapped-types';
import { CreateStaffDto } from './create-staff.dto.js';

export class UpdateStaffDto extends PartialType(
  OmitType(CreateStaffDto, ['password', 'role'] as const),
) {}
