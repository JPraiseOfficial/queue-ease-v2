import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
import {
  LoginResponseDto,
  RefreshResponseDto,
  SignupResponseDto,
} from './dto/auth-response.dto.js';
import { MessageResponseDto } from '../../core/swagger/dto/message-response.dto.js';
import { ApiErrorResponses } from '../../core/swagger/decorators/api-error-responses.decorator.js';
import { Throttle } from '@nestjs/throttler';
import {
  RATE_LIMIT_POLICIES,
  RateLimitTrackers,
} from '../../core/rate-limit/rate-limit.policies.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation({
    summary: 'Create a manager account and organization',
    description:
      'Creates an organization and its first MANAGER user in one transaction, then returns an access/refresh token pair. A verification email is queued in the background.',
  })
  @ApiResponse({
    status: 201,
    description: 'User and organization created successfully.',
    type: SignupResponseDto,
  })
  @ApiErrorResponses(400, 409, 500)
  @HttpCode(HttpStatus.CREATED)
  @Public()
  @Throttle(RATE_LIMIT_POLICIES.signup.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.signup.trackers)
  @Post('signup')
  async signup(@Body() dto: SignupDto) {
    const result = await this.authService.signup(dto);
    return {
      status: 'success',
      message: 'User created successfully',
      ...result,
    };
  }

  @ApiOperation({
    summary: 'Log in',
    description:
      'Authenticates a user and returns a rotating refresh token plus a short-lived access token.',
  })
  @ApiResponse({
    status: 200,
    description: 'User logged in successfully.',
    type: LoginResponseDto,
  })
  @ApiErrorResponses(400, 401, 500)
  @HttpCode(HttpStatus.OK)
  @Public()
  @Throttle(RATE_LIMIT_POLICIES.login.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.login.trackers)
  @Post('login')
  async signIn(@Body() dto: LoginDto) {
    const result = await this.authService.login(dto.email, dto.password);
    return {
      status: 'success',
      message: 'User Logged in successfully',
      ...result,
    };
  }

  @ApiOperation({
    summary: 'Rotate a refresh token',
    description:
      'Exchanges a valid refresh token for a new access/refresh token pair. Reusing a rotated token revokes the whole token family.',
  })
  @ApiResponse({
    status: 200,
    description: 'Token refreshed successfully.',
    type: RefreshResponseDto,
  })
  @ApiErrorResponses(400, 401, 500)
  @HttpCode(HttpStatus.OK)
  @Public()
  @Throttle(RATE_LIMIT_POLICIES.refresh.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.refresh.trackers)
  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto) {
    const result = await this.authService.refresh(dto.refreshToken);
    return {
      status: 'success',
      message: 'Token refreshed successfully',
      ...result,
    };
  }

  @ApiBearerAuth('bearerAuth')
  @ApiOperation({
    summary: 'Log out',
    description:
      'Revokes the supplied refresh token, or every active refresh token for the user when no token is supplied.',
  })
  @ApiResponse({
    status: 200,
    description: 'User logged out successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(401, 500)
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(@CurrentUser('id') userId: string, @Body() dto: LogoutDto) {
    const result = await this.authService.logout(userId, dto.refreshToken);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @ApiOperation({
    summary: 'Verify an email address',
    description:
      'Consumes the verification token sent by email and marks the account email as verified.',
  })
  @ApiQuery({
    name: 'token',
    required: true,
    type: String,
    description: 'Email verification token from the verification email.',
  })
  @ApiResponse({
    status: 200,
    description: 'Email verified successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(400, 404, 500)
  @HttpCode(HttpStatus.OK)
  @Public()
  @Throttle(RATE_LIMIT_POLICIES.verifyEmail.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.verifyEmail.trackers)
  @Get('verify-email')
  async verifyEmail(@Query() query: VerifyEmailDto) {
    const result = await this.authService.verifyEmail(query.token);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @ApiBearerAuth('bearerAuth')
  @ApiOperation({
    summary: 'Resend the verification email',
    description:
      'Queues another verification email for the authenticated user if the account is not already verified.',
  })
  @ApiResponse({
    status: 200,
    description: 'Verification email sent successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(400, 401, 404, 500, 503)
  @HttpCode(HttpStatus.OK)
  @Throttle(RATE_LIMIT_POLICIES.resendVerification.throttle)
  @Post('resend-verification')
  async resendVerification(@CurrentUser('id') userId: string) {
    const result = await this.authService.resendVerificationEmail(userId);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @ApiOperation({
    summary: 'Request a password reset',
    description:
      'Sends a password reset link to a verified MANAGER or ADMIN account. STAFF accounts cannot reset passwords this way.',
  })
  @ApiResponse({
    status: 200,
    description: 'Password reset email sent successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(400, 403, 404, 500, 503)
  @HttpCode(HttpStatus.OK)
  @Public()
  @Throttle(RATE_LIMIT_POLICIES.forgotPassword.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.forgotPassword.trackers)
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    const result = await this.authService.forgotPassword(dto.email);
    return {
      status: 'success',
      message: result.message,
    };
  }

  @ApiOperation({
    summary: 'Reset a password with a reset token',
    description:
      'Consumes a password reset token from the query string and sets a new password. All active refresh tokens for the user are revoked.',
  })
  @ApiQuery({
    name: 'token',
    required: true,
    type: String,
    description: 'Password reset token from the reset email.',
  })
  @ApiResponse({
    status: 200,
    description: 'Password reset successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(400, 403, 404, 500)
  @HttpCode(HttpStatus.OK)
  @Public()
  @Throttle(RATE_LIMIT_POLICIES.resetPassword.throttle)
  @RateLimitTrackers(RATE_LIMIT_POLICIES.resetPassword.trackers)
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

  @ApiBearerAuth('bearerAuth')
  @ApiOperation({
    summary: 'Change the current password',
    description:
      'Verifies the old password, stores the new password, and revokes all active refresh tokens for the user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Password updated successfully.',
    type: MessageResponseDto,
  })
  @ApiErrorResponses(400, 401, 404, 500)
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
