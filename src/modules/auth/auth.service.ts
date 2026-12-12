import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { UserRole } from '../../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { PasswordService } from '../../common/services/password.service.js';
import {
  generateToken as generateRefreshToken,
  hashToken as hashRefreshToken,
} from '../../common/utils/crypto.util.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { OrganizationService } from '../organization/organization.service.js';
import { UserService } from '../user/user.service.js';
import { EmailProducer } from '../email/email.producer.js';
import {
  ACCESS_TOKEN_EXPIRES_IN,
  EMAIL_VERIFICATION_TOKEN_EXPIRES_IN,
  PASSWORD_RESET_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
} from './auth.constants.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { SignupDto } from './dto/signup.dto.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly userService: UserService,
    private readonly organizationService: OrganizationService,
    private readonly jwtService: JwtService,
    private readonly passwordService: PasswordService,
    private readonly emailProducer: EmailProducer,
  ) {}

  async signup(data: SignupDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const organization = await this.organizationService.createOrganization(
        data.organization,
        tx,
      );
      const user = await this.userService.createUserAsManager(
        data.user,
        organization.id,
        tx,
      );
      return { user, organization };
    });

    const { user, organization } = result;

    const verificationToken = await this.jwtService.signAsync(
      { id: user.id },
      { expiresIn: EMAIL_VERIFICATION_TOKEN_EXPIRES_IN },
    );
    void this.emailProducer
      .enqueueVerificationEmail({
        email: user.email,
        name: user.name,
        token: verificationToken,
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Failed to queue verification email for ${user.email}: ${this.describeError(error)}`,
        );
      });

    const token = await this.generateAccessToken({
      id: user.id,
      role: user.role,
      orgId: organization.id,
      serviceId: user.serviceId,
    });
    const refreshToken = await this.createRefreshToken(user.id, randomUUID());

    return { token, refreshToken, user, organization };
  }

  async login(email: string, password: string) {
    const user = await this.userService.getUserByEmail(email);
    if (
      !user ||
      !(await this.passwordService.verifyPassword(password, user.password))
    ) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.organization) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const token = await this.generateAccessToken({
      id: user.id,
      role: user.role,
      orgId: user.organization.id,
      serviceId: user.serviceId,
    });
    const refreshToken = await this.createRefreshToken(user.id, randomUUID());

    const { password: _password, ...safeUser } = user;
    return { token, refreshToken, user: safeUser };
  }

  async refresh(rawRefreshToken: string) {
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(rawRefreshToken) },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (storedToken.revokedAt) {
      await this.revokeRefreshFamily(storedToken.familyId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (storedToken.expiresAt <= new Date()) {
      await this.revokeRefreshFamily(storedToken.familyId);
      throw new UnauthorizedException('Refresh token expired');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: storedToken.userId },
      include: { organization: true },
    });

    if (!user || !user.organization) {
      await this.revokeRefreshFamily(storedToken.familyId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    const rotated = await this.prisma.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (rotated.count !== 1) {
      await this.revokeRefreshFamily(storedToken.familyId);
      throw new UnauthorizedException('Invalid refresh token');
    }

    const token = await this.generateAccessToken({
      id: user.id,
      role: user.role,
      orgId: user.organization.id,
      serviceId: user.serviceId,
    });
    const refreshToken = await this.createRefreshToken(
      user.id,
      storedToken.familyId,
    );

    return { token, refreshToken };
  }

  async logout(userId: string, refreshToken?: string) {
    const where = refreshToken
      ? {
          userId,
          tokenHash: hashRefreshToken(refreshToken),
          revokedAt: null,
        }
      : { userId, revokedAt: null };

    await this.prisma.refreshToken.updateMany({
      where,
      data: { revokedAt: new Date() },
    });

    return { message: 'User logged out successfully' };
  }

  async changePassword(userId: string, data: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User account not found');
    }
    if (
      !(await this.passwordService.verifyPassword(
        data.oldPassword,
        user.password,
      ))
    ) {
      throw new UnauthorizedException('Invalid old password');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password: await this.passwordService.hashPassword(data.newPassword),
      },
    });

    await this.revokeAllRefreshTokens(userId);

    return { message: 'Password updated successfully' };
  }

  async verifyEmail(token: string) {
    let decoded: { id: string };

    try {
      decoded = await this.jwtService.verifyAsync<{ id: string }>(token);
    } catch {
      throw new BadRequestException('Invalid or expired verification link');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.id },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.isEmailVerified) {
      throw new BadRequestException('Email is already verified');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { isEmailVerified: true },
    });

    return { message: 'Email verified successfully' };
  }

  async resendVerificationEmail(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.isEmailVerified) {
      throw new BadRequestException('Email is already verified');
    }

    const verificationToken = await this.jwtService.signAsync(
      { id: user.id },
      { expiresIn: EMAIL_VERIFICATION_TOKEN_EXPIRES_IN },
    );
    await this.enqueueOrFail(
      () =>
        this.emailProducer.enqueueVerificationEmail({
          email: user.email,
          name: user.name,
          token: verificationToken,
        }),
      'Unable to send Verification mail. Please, try again later',
      `Failed to enqueue verification email for ${user.email}`,
    );

    return { message: 'Verification email sent successfully' };
  }

  async forgotPassword(email: string) {
    const user = await this.userService.getUserByEmail(email);
    if (!user) {
      throw new NotFoundException('email does not exist');
    }
    if (user.role === UserRole.STAFF || !user.isEmailVerified) {
      throw new ForbiddenException(
        'Password reset is only available to verified Managers and Admins',
      );
    }

    const token = randomUUID();
    const expiry = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

    await this.prisma.passwordResetToken.upsert({
      where: { email },
      update: { token, expiry },
      create: { email, token, expiry },
    });

    await this.enqueueOrFail(
      () =>
        this.emailProducer.enqueuePasswordResetEmail({
          email: user.email,
          name: user.name,
          token,
        }),
      'Unable to send Password Reset mail. Please, try again later',
      `Failed to enqueue password reset email for ${user.email}`,
    );

    return { message: 'Password reset email sent successfully' };
  }

  async resetPassword(token: string, newPassword: string) {
    const resetRecord = await this.prisma.passwordResetToken.findFirst({
      where: { token },
    });

    if (!resetRecord) {
      throw new BadRequestException('Invalid or expired password reset link');
    }

    if (resetRecord.expiry < new Date()) {
      await this.prisma.passwordResetToken.delete({
        where: { email: resetRecord.email },
      });
      throw new BadRequestException(
        'Password reset link has expired. Please request a new one',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email: resetRecord.email },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role === UserRole.STAFF) {
      throw new ForbiddenException(
        'Desk officers cannot reset passwords. Please contact your administrator',
      );
    }

    const password = await this.passwordService.hashPassword(newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { email: resetRecord.email },
        data: { password },
      });
      await tx.passwordResetToken.delete({
        where: { email: resetRecord.email },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return {
      message:
        'Password reset successfully. Please login with your new password',
    };
  }

  private async enqueueOrFail(
    enqueue: () => Promise<unknown>,
    publicMessage: string,
    logContext: string,
  ): Promise<void> {
    try {
      await enqueue();
    } catch (error) {
      this.logger.error(
        `${logContext}: ${this.describeError(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new ServiceUnavailableException(publicMessage);
    }
  }

  private describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private async createRefreshToken(
    userId: string,
    familyId: string,
  ): Promise<string> {
    const refreshToken = generateRefreshToken();

    await this.prisma.refreshToken.create({
      data: {
        tokenHash: hashRefreshToken(refreshToken),
        userId,
        familyId,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });

    return refreshToken;
  }

  private async revokeRefreshFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async revokeAllRefreshTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async generateAccessToken(
    payload: AuthenticatedUser,
  ): Promise<string> {
    return this.jwtService.signAsync(
      {
        ...payload,
        serviceId: payload.role === UserRole.STAFF ? payload.serviceId : null,
      },
      {
        expiresIn: ACCESS_TOKEN_EXPIRES_IN,
      },
    );
  }
}
