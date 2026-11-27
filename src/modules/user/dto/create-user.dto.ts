import {
  IsEmail,
  IsIn,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { UserRole } from '../../../../generated/prisma/enums.js';

export class CreateUserDto {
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

  @IsIn([UserRole.ADMIN, UserRole.STAFF])
  role!: 'ADMIN' | 'STAFF';

  @IsUUID()
  serviceId!: string;
}
