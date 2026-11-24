import {
  IsEmail,
  IsIn,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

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

  @IsIn(['admin', 'user'])
  role!: 'admin' | 'user';

  @IsUUID()
  serviceId!: string;
}
