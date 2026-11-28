import {
  IsEmail,
  IsIn,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { UserRole } from '../../../../generated/prisma/enums.js';

// This is for the Auth module to import for Signup DTO which creates an account as a MANAGER by default
export class BaseUserDto {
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
}

export class CreateUserDto extends BaseUserDto {
  @IsIn([UserRole.ADMIN, UserRole.STAFF])
  role!: 'ADMIN' | 'STAFF';

  @IsUUID()
  serviceId!: string;
}
