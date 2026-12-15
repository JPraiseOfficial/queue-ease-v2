import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { UserRole } from '../../../../generated/prisma/enums.js';

export class ChangeRoleDto {
  @ApiProperty({
    example: UserRole.STAFF,
    enum: [UserRole.ADMIN, UserRole.STAFF],
  })
  @IsIn([UserRole.ADMIN, UserRole.STAFF])
  role!: 'ADMIN' | 'STAFF';
}
