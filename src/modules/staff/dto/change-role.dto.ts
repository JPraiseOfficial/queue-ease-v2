import { IsIn } from 'class-validator';

export class ChangeRoleDto {
  @IsIn(['admin', 'staff'])
  role!: 'admin' | 'staff';
}
