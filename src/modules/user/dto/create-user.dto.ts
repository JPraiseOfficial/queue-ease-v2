import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ example: 'Jane Doe', minLength: 5 })
  @IsString()
  @MinLength(5)
  name!: string;

  @ApiProperty({ example: 'jane@queueease.clinic' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '08012345678', minLength: 11 })
  @IsString()
  @MinLength(11)
  phone!: string;

  @ApiProperty({ example: 'Password123', minLength: 6 })
  @IsString()
  @MinLength(6)
  password!: string;
}

export class CreateUserDto extends BaseUserDto {
  @ApiProperty({
    example: UserRole.STAFF,
    enum: [UserRole.ADMIN, UserRole.STAFF],
  })
  @IsIn([UserRole.ADMIN, UserRole.STAFF])
  role!: 'ADMIN' | 'STAFF';

  @ApiProperty({
    example: '0b8a1f6e-0a1f-4f7a-9e8b-0f7d3f7c6a11',
    format: 'uuid',
  })
  @IsUUID()
  serviceId!: string;
}
