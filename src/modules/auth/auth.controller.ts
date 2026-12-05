import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { SignupDto } from './dto/signup.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @HttpCode(HttpStatus.CREATED)
  @Public()
  @Post('signup')
  async signup(@Body() dto: SignupDto) {
    const result = await this.authService.signup(dto);
    return {
      status: 'success',
      message: 'User created successfully',
      ...result,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Public()
  @Post('login')
  async signIn(@Body() dto: LoginDto) {
    const result = await this.authService.login(dto.email, dto.password);
    return {
      status: 'success',
      message: 'User Logged in successfully',
      ...result,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Public()
  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto) {
    const result = await this.authService.refresh(dto.refreshToken);
    return {
      status: 'success',
      message: 'Token refreshed successfully',
      ...result,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(@CurrentUser('id') userId: string, @Body() dto: LogoutDto) {
    const result = await this.authService.logout(userId, dto.refreshToken);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Public()
  @Get('verify-email')
  async verifyEmail(@Query() query: VerifyEmailDto) {
    const result = await this.authService.verifyEmail(query.token);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Post('resend-verification')
  async resendVerification(@CurrentUser('id') userId: string) {
    const result = await this.authService.resendVerificationEmail(userId);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Public()
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    const result = await this.authService.forgotPassword(dto.email);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Public()
  @Post('reset-password')
  async resetPassword(
    @Query('token') token: string,
    @Body() dto: ResetPasswordDto,
  ) {
    const result = await this.authService.resetPassword(token, dto.newPassword);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @HttpCode(HttpStatus.OK)
  @Post('change-password')
  async changePassword(
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    const result = await this.authService.changePassword(userId, dto);
    return {
      status: 'success',
      message: result.message,
    };
  }
}
