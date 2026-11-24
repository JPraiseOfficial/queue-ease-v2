import { IsIn } from 'class-validator';

export class ChangeRoleDto {
  @IsIn(['admin', 'user'])
  role!: 'admin' | 'user';
}
