import { IsIn } from 'class-validator';
import { UserRole } from '../../../../generated/prisma/enums.js';

export class ChangeRoleDto {
  @IsIn([UserRole.ADMIN, UserRole.STAFF])
  role!: 'ADMIN' | 'STAFF';
}
