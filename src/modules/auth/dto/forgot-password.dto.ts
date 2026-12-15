import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'jane@queueease.clinic' })
  @IsEmail()
  @IsNotEmpty()
  email!: string;
}
