import {
  IsEmail,
  IsIn,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export class CreateStaffDto {
  @IsString()
  @MinLength(5)
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(11)
  phone!: string;

  @IsString()
  @MinLength(6)
  password!: string;

  @IsIn(['admin', 'staff'])
  role!: 'admin' | 'staff';

  @IsUUID()
  serviceId!: string;
}
