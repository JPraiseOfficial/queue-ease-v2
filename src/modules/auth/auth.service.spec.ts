import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { MockInstance } from 'vitest';
import { Prisma } from '../../../generated/prisma/client.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import { PasswordService } from '../../common/services/password.service.js';
import { hashToken as hashRefreshToken } from '../../common/utils/crypto.util.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { OrganizationService } from '../organization/organization.service.js';
import { UserService } from '../user/user.service.js';
import {
  buildSignupDto,
  buildPasswordResetRecord,
  buildRefreshTokenRecord,
} from '../../../test/factories/auth.factory.js';
import { buildOrganization } from '../../../test/factories/organization.factory.js';
import {
  buildAdmin,
  buildManager,
  buildStaff,
  toPublicUser,
} from '../../../test/factories/user.factory.js';
import {
  createPrismaMock,
  type MockFn,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import {
  ACCESS_TOKEN_EXPIRES_IN,
  EMAIL_VERIFICATION_TOKEN_EXPIRES_IN,
  REFRESH_TOKEN_TTL_MS,
} from './auth.constants.js';
import { EmailProducer } from '../email/email.producer.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let tx: {
    user: { update: MockFn };
    passwordResetToken: { delete: MockFn };
    refreshToken: { updateMany: MockFn };
  };
  let prisma: PrismaMock;
  let userService: {
    createUserAsManager: MockFn;
    getUserByEmail: MockFn;
  };
  let organizationService: { createOrganization: MockFn };
  let jwtService: { signAsync: MockFn; verifyAsync: MockFn };
  let passwordService: { hashPassword: MockFn; verifyPassword: MockFn };
  let emailProducer: {
    enqueueVerificationEmail: MockFn;
    enqueuePasswordResetEmail: MockFn;
  };
  let errorSpy: MockInstance;

  const organization = buildOrganization();
  const manager = buildManager({
    organization,
    orgId: organization.id,
  });
  const staff = buildStaff({
    organization,
    orgId: organization.id,
  });
  const admin = buildAdmin({
    organization,
    orgId: organization.id,
  });
  const managerPublic = toPublicUser(manager);
  const signupDto = buildSignupDto({
    user: {
      name: manager.name,
      email: manager.email,
      phone: manager.phone,
    },
    organization: {
      name: organization.name,
      email: organization.email,
      phone: organization.phone,
      location: organization.location,
      availability: organization.availability as 'weekdays',
      orgCode: organization.orgCode,
    },
  });

  beforeEach(async () => {
    errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    tx = {
      user: { update: vi.fn() },
      passwordResetToken: { delete: vi.fn() },
      refreshToken: { updateMany: vi.fn() },
    };

    prisma = createPrismaMock();
    prisma.$transaction.mockImplementation(
      async (callback: (client: typeof tx) => unknown) => callback(tx),
    );

    userService = {
      createUserAsManager: vi.fn(),
      getUserByEmail: vi.fn(),
    };
    organizationService = { createOrganization: vi.fn() };
    jwtService = { signAsync: vi.fn(), verifyAsync: vi.fn() };
    passwordService = { hashPassword: vi.fn(), verifyPassword: vi.fn() };
    emailProducer = {
      enqueueVerificationEmail: vi.fn(),
      enqueuePasswordResetEmail: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: UserService, useValue: userService },
        { provide: OrganizationService, useValue: organizationService },
        { provide: JwtService, useValue: jwtService },
        { provide: PasswordService, useValue: passwordService },
        { provide: EmailProducer, useValue: emailProducer },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('signup', () => {
    beforeEach(() => {
      organizationService.createOrganization.mockResolvedValue(organization);
      userService.createUserAsManager.mockResolvedValue(managerPublic);
      emailProducer.enqueueVerificationEmail.mockResolvedValue(undefined);
      jwtService.signAsync.mockResolvedValue('signed-token');
      prisma.refreshToken.create.mockResolvedValue({});
    });

    it('creates the organization then the Manager inside one transaction', async () => {
      const result = await service.signup(signupDto);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(organizationService.createOrganization).toHaveBeenCalledWith(
        signupDto.organization,
        tx,
      );
      expect(userService.createUserAsManager).toHaveBeenCalledWith(
        signupDto.user,
        organization.id,
        tx,
      );
      expect(result.user.role).toBe(UserRole.MANAGER);
      expect(result.organization).toEqual(organization);
    });

    it('forces MANAGER and a null serviceId and returns a safe user', async () => {
      const result = await service.signup(signupDto);

      expect(result.token).toBeTruthy();
      expect(result.user).not.toHaveProperty('password');
      expect(jwtService.signAsync).toHaveBeenLastCalledWith(
        expect.objectContaining({
          id: manager.id,
          role: UserRole.MANAGER,
          orgId: organization.id,
          serviceId: null,
        }),
        { expiresIn: ACCESS_TOKEN_EXPIRES_IN },
      );
    });

    it('signs a 30 minute verification token and enqueues the verification email', async () => {
      await service.signup(signupDto);

      expect(jwtService.signAsync).toHaveBeenNthCalledWith(
        1,
        { id: manager.id },
        { expiresIn: EMAIL_VERIFICATION_TOKEN_EXPIRES_IN },
      );
      expect(emailProducer.enqueueVerificationEmail).toHaveBeenCalledWith({
        email: manager.email,
        name: manager.name,
        token: 'signed-token',
      });
    });

    it('returns an opaque refresh token and stores only its hash', async () => {
      const result = await service.signup(signupDto);

      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.refreshToken).not.toBe(result.token);
      expect(jwtService.signAsync).toHaveBeenCalledTimes(2);
      expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);

      const createArgs = prisma.refreshToken.create.mock.calls[0]?.[0] as {
        data: {
          tokenHash: string;
          userId: string;
          familyId: string;
          expiresAt: Date;
        };
      };
      expect(createArgs.data.userId).toBe(manager.id);
      expect(createArgs.data.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(createArgs.data.tokenHash).toBe(
        hashRefreshToken(result.refreshToken),
      );
      expect(createArgs.data.expiresAt.getTime()).toBeGreaterThan(
        Date.now() + REFRESH_TOKEN_TTL_MS - 60_000,
      );
    });

    it('creates the user and queues the verification email job', async () => {
      await service.signup(signupDto);

      expect(userService.createUserAsManager).toHaveBeenCalledTimes(1);
      expect(emailProducer.enqueueVerificationEmail).toHaveBeenCalledWith({
        email: manager.email,
        name: manager.name,
        token: 'signed-token',
      });
    });

    it('still completes signup when queueing the verification email fails', async () => {
      emailProducer.enqueueVerificationEmail.mockRejectedValue(
        new Error('Redis unavailable'),
      );

      await expect(service.signup(signupDto)).resolves.toBeDefined();
      expect(userService.createUserAsManager).toHaveBeenCalledTimes(1);
    });

    it('stops before creating a user or sending email when organization creation fails', async () => {
      organizationService.createOrganization.mockRejectedValue(
        new ConflictException('Organization with this name already exists!'),
      );

      await expect(service.signup(signupDto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(userService.createUserAsManager).not.toHaveBeenCalled();
      expect(emailProducer.enqueueVerificationEmail).not.toHaveBeenCalled();
    });

    it('skips email sending when user creation fails', async () => {
      userService.createUserAsManager.mockRejectedValue(
        new ConflictException('User Email or Phone already exists!'),
      );

      await expect(service.signup(signupDto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(emailProducer.enqueueVerificationEmail).not.toHaveBeenCalled();
    });

    it('propagates transaction callback rejections unchanged', async () => {
      const failure = new Error('transaction exploded');
      prisma.$transaction.mockRejectedValue(failure);

      await expect(service.signup(signupDto)).rejects.toBe(failure);
    });

    it('propagates a database unique-constraint race unchanged', async () => {
      const failure = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        { code: 'P2002', clientVersion: 'test' },
      );
      prisma.$transaction.mockRejectedValue(failure);

      await expect(service.signup(signupDto)).rejects.toBe(failure);
    });

    it('propagates a duplicate organization conflict', async () => {
      const conflict = new ConflictException(
        'Organization with this code already exists!',
      );
      organizationService.createOrganization.mockRejectedValueOnce(conflict);

      await expect(service.signup(signupDto)).rejects.toBe(conflict);
      expect(userService.createUserAsManager).not.toHaveBeenCalled();
    });

    it('propagates a duplicate user conflict', async () => {
      const conflict = new ConflictException(
        'User Email or Phone already exists!',
      );
      userService.createUserAsManager.mockRejectedValueOnce(conflict);

      await expect(service.signup(signupDto)).rejects.toBe(conflict);
      expect(emailProducer.enqueueVerificationEmail).not.toHaveBeenCalled();
    });

    it('propagates access-token signing failure and returns no success payload', async () => {
      jwtService.signAsync
        .mockResolvedValueOnce('verification-token')
        .mockRejectedValueOnce(new Error('JWT signing failed'));

      await expect(service.signup(signupDto)).rejects.toThrow(
        'JWT signing failed',
      );
    });
  });

  describe('login', () => {
    beforeEach(() => {
      passwordService.verifyPassword.mockResolvedValue(true);
      jwtService.signAsync.mockResolvedValue('access-token');
      prisma.refreshToken.create.mockResolvedValue({});
    });

    it.each([
      ['Manager', manager],
      ['Admin', admin],
      ['Staff', staff],
    ])('returns access and refresh tokens for a valid %s', async (_, user) => {
      userService.getUserByEmail.mockResolvedValue(user);

      const result = await service.login(user.email, 'plain-password');

      expect(result.token).toBe('access-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.refreshToken).not.toBe(result.token);
      expect(result.user).not.toHaveProperty('password');
      expect(result.user.organization).toEqual(organization);
    });

    it('signs the access token with a 30 minute expiry', async () => {
      userService.getUserByEmail.mockResolvedValue(manager);

      await service.login(manager.email, 'plain-password');

      expect(jwtService.signAsync).toHaveBeenCalledTimes(1);
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: manager.id,
          role: manager.role,
          orgId: organization.id,
          serviceId: null,
        }),
        { expiresIn: ACCESS_TOKEN_EXPIRES_IN },
      );
    });

    it('stores a refresh token expiring in seven days without signing it as a JWT', async () => {
      userService.getUserByEmail.mockResolvedValue(manager);

      await service.login(manager.email, 'plain-password');

      const createArgs = prisma.refreshToken.create.mock.calls[0]?.[0] as {
        data: { expiresAt: Date; tokenHash: string };
      };
      expect(jwtService.signAsync).toHaveBeenCalledTimes(1);
      expect(createArgs.data.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(createArgs.data.expiresAt.getTime()).toBeGreaterThan(
        Date.now() + REFRESH_TOKEN_TTL_MS - 60_000,
      );
      expect(createArgs.data.expiresAt.getTime()).toBeLessThan(
        Date.now() + REFRESH_TOKEN_TTL_MS + 60_000,
      );
    });

    it('nulls serviceId for a Manager', async () => {
      userService.getUserByEmail.mockResolvedValue(manager);

      await service.login(manager.email, 'plain-password');

      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: manager.id,
          role: UserRole.MANAGER,
          serviceId: null,
        }),
        expect.anything(),
      );
    });

    it('nulls serviceId for an Admin', async () => {
      userService.getUserByEmail.mockResolvedValue(admin);

      await service.login(admin.email, 'plain-password');

      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: admin.id,
          role: UserRole.ADMIN,
          serviceId: null,
        }),
        expect.anything(),
      );
    });

    it('preserves serviceId for Staff', async () => {
      userService.getUserByEmail.mockResolvedValue(staff);

      await service.login(staff.email, 'plain-password');

      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: staff.id,
          role: UserRole.STAFF,
          serviceId: staff.serviceId,
        }),
        expect.anything(),
      );
    });

    it('returns generic 401 for an unknown email without comparing a password', async () => {
      userService.getUserByEmail.mockResolvedValue(null);

      await expect(
        service.login('missing@example.com', 'plain-password'),
      ).rejects.toMatchObject({
        status: 401,
        message: 'Invalid credentials',
      });
      expect(passwordService.verifyPassword).not.toHaveBeenCalled();
    });

    it('returns the same generic 401 for a wrong password', async () => {
      userService.getUserByEmail.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(false);

      await expect(
        service.login(manager.email, 'wrong-password'),
      ).rejects.toMatchObject({
        status: 401,
        message: 'Invalid credentials',
      });
    });

    it('allows an unverified email to log in', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...manager,
        isEmailVerified: false,
      });

      await expect(
        service.login(manager.email, 'plain-password'),
      ).resolves.toMatchObject({ token: 'access-token' });
    });

    it('fails safely when the organization relation is missing', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...manager,
        organization: null,
      });

      await expect(
        service.login(manager.email, 'plain-password'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('persists only a hash of the refresh token', async () => {
      userService.getUserByEmail.mockResolvedValue(manager);

      const result = await service.login(manager.email, 'plain-password');

      expect(prisma.refreshToken.create).toHaveBeenCalled();
      const createArgs = prisma.refreshToken.create.mock.calls[0]?.[0] as {
        data: { tokenHash: string };
      };
      expect(createArgs.data.tokenHash).toBe(
        hashRefreshToken(result.refreshToken),
      );
      expect(JSON.stringify(createArgs)).not.toContain(result.refreshToken);
    });
  });

  describe('changePassword', () => {
    it('verifies the old password, hashes the new one, and updates the user', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(true);
      passwordService.hashPassword.mockResolvedValue('new-hash');
      prisma.user.update.mockResolvedValue({
        ...manager,
        password: 'new-hash',
      });

      await expect(
        service.changePassword(manager.id, {
          oldPassword: 'old-password',
          newPassword: 'new-password',
        }),
      ).resolves.toEqual({ message: 'Password updated successfully' });

      expect(passwordService.verifyPassword).toHaveBeenCalledWith(
        'old-password',
        manager.password,
      );
      expect(passwordService.hashPassword).toHaveBeenCalledWith('new-password');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: manager.id },
        data: { password: 'new-hash' },
      });
    });

    it('returns 401 for a wrong old password without hashing or updating', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(false);

      await expect(
        service.changePassword(manager.id, {
          oldPassword: 'wrong-password',
          newPassword: 'new-password',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(passwordService.hashPassword).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('persists the new hash so the old password can no longer be used', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(true);
      passwordService.hashPassword.mockResolvedValue('new-hash');

      await service.changePassword(manager.id, {
        oldPassword: 'old-password',
        newPassword: 'new-password',
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: manager.id },
        data: { password: 'new-hash' },
      });
      expect(prisma.user.update.mock.calls[0]?.[0].data.password).not.toBe(
        'new-password',
      );
    });

    it('defines same old/new password as a normal success', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(true);
      passwordService.hashPassword.mockResolvedValue('same-hash');

      await expect(
        service.changePassword(manager.id, {
          oldPassword: 'same-password',
          newPassword: 'same-password',
        }),
      ).resolves.toEqual({ message: 'Password updated successfully' });
    });

    it('revokes refresh sessions after a password change', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(true);
      passwordService.hashPassword.mockResolvedValue('new-hash');
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      await service.changePassword(manager.id, {
        oldPassword: 'old-password',
        newPassword: 'new-password',
      });

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: manager.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('uses only the authenticated user id passed to the method', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.verifyPassword.mockResolvedValue(true);
      passwordService.hashPassword.mockResolvedValue('new-hash');

      await service.changePassword(manager.id, {
        oldPassword: 'old-password',
        newPassword: 'new-password',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: manager.id },
      });
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: manager.id } }),
      );
    });
  });

  describe('verifyEmail', () => {
    it('marks the user as verified for a valid token', async () => {
      jwtService.verifyAsync.mockResolvedValue({ id: manager.id });
      prisma.user.findUnique.mockResolvedValue({
        ...manager,
        isEmailVerified: false,
      });
      prisma.user.update.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });

      await expect(service.verifyEmail('valid-token')).resolves.toEqual({
        message: expect.any(String),
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: manager.id },
        data: { isEmailVerified: true },
      });
    });

    it('returns 400 for an invalid or expired token', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(service.verifyEmail('bad-token')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('returns 404 when the token points to a missing user', async () => {
      jwtService.verifyAsync.mockResolvedValue({ id: 'missing-user' });
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.verifyEmail('valid-but-orphaned-token'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 400 when the user is already verified', async () => {
      jwtService.verifyAsync.mockResolvedValue({ id: manager.id });
      prisma.user.findUnique.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });

      await expect(service.verifyEmail('used-token')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('fails a reused token after verification', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({ ...manager, isEmailVerified: false })
        .mockResolvedValueOnce({ ...manager, isEmailVerified: true });
      jwtService.verifyAsync.mockResolvedValue({ id: manager.id });
      prisma.user.update.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });

      await service.verifyEmail('one-time-token');

      await expect(
        service.verifyEmail('one-time-token'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('resendVerificationEmail', () => {
    it('signs a fresh 30 minute token and sends it using the user id', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...manager,
        isEmailVerified: false,
      });
      jwtService.signAsync.mockResolvedValue('resent-token');
      emailProducer.enqueueVerificationEmail.mockResolvedValue(undefined);

      await expect(
        service.resendVerificationEmail(manager.id),
      ).resolves.toEqual({ message: expect.any(String) });
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        { id: manager.id },
        { expiresIn: EMAIL_VERIFICATION_TOKEN_EXPIRES_IN },
      );
      expect(emailProducer.enqueueVerificationEmail).toHaveBeenCalledWith({
        email: manager.email,
        name: manager.name,
        token: 'resent-token',
      });
    });

    it('fails with a short 503 message and logs the underlying verification queue error', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...manager,
        isEmailVerified: false,
      });
      jwtService.signAsync.mockResolvedValue('resent-token');
      const failure = new Error('Redis unavailable');
      emailProducer.enqueueVerificationEmail.mockRejectedValue(failure);

      await expect(
        service.resendVerificationEmail(manager.id),
      ).rejects.toMatchObject({
        message: 'Unable to send Verification mail. Please, try again later',
      });
      expect(errorSpy).toHaveBeenCalledWith(
        `Failed to enqueue verification email for ${manager.email}: Redis unavailable`,
        failure.stack,
      );
    });

    it('returns 404 when the token user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.resendVerificationEmail('missing-user'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 400 when the email is already verified', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });

      await expect(
        service.resendVerificationEmail(manager.id),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(emailProducer.enqueueVerificationEmail).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword', () => {
    it('upserts a 30 minute reset token and sends the email for a verified Manager', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });
      prisma.passwordResetToken.upsert.mockResolvedValue({});
      emailProducer.enqueuePasswordResetEmail.mockResolvedValue(undefined);

      await expect(service.forgotPassword(manager.email)).resolves.toEqual({
        message: expect.any(String),
      });

      expect(prisma.passwordResetToken.upsert).toHaveBeenCalledTimes(1);
      const upsert = prisma.passwordResetToken.upsert.mock.calls[0]?.[0] as {
        where: { email: string };
        update: { expiry: Date };
        create: { email: string; token: string; expiry: Date };
      };
      expect(upsert.where.email).toBe(manager.email);
      expect(upsert.create.email).toBe(manager.email);
      expect(upsert.create.token).toBeTruthy();
      expect(upsert.create.expiry.getTime()).toBeGreaterThan(
        Date.now() + 25 * 60 * 1000,
      );
      expect(upsert.create.expiry.getTime()).toBeLessThan(
        Date.now() + 35 * 60 * 1000,
      );
      expect(emailProducer.enqueuePasswordResetEmail).toHaveBeenCalledWith({
        email: manager.email,
        name: manager.name,
        token: upsert.create.token,
      });
    });

    it('fails with a short 503 message and logs the underlying reset queue error', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });
      prisma.passwordResetToken.upsert.mockResolvedValue({});
      const failure = new Error('Redis unavailable');
      emailProducer.enqueuePasswordResetEmail.mockRejectedValue(failure);

      await expect(service.forgotPassword(manager.email)).rejects.toMatchObject({
        message: 'Unable to send Password Reset mail. Please, try again later',
      });
      expect(errorSpy).toHaveBeenCalledWith(
        `Failed to enqueue password reset email for ${manager.email}: Redis unavailable`,
        failure.stack,
      );
    });

    it('updates an existing reset token instead of creating a duplicate', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...manager,
        isEmailVerified: true,
      });
      prisma.passwordResetToken.upsert.mockResolvedValue({});
      emailProducer.enqueuePasswordResetEmail.mockResolvedValue(undefined);

      await service.forgotPassword(manager.email);

      const upsert = prisma.passwordResetToken.upsert.mock.calls[0]?.[0];
      expect(upsert).toHaveProperty('update');
      expect(upsert).toHaveProperty('create');
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });

    it('returns 403 for a Staff account', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...staff,
        isEmailVerified: true,
      });

      await expect(service.forgotPassword(staff.email)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.passwordResetToken.upsert).not.toHaveBeenCalled();
    });

    it('returns 403 for an unverified account', async () => {
      userService.getUserByEmail.mockResolvedValue({
        ...manager,
        isEmailVerified: false,
      });

      await expect(
        service.forgotPassword(manager.email),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns 404 with the documented message for an unknown email', async () => {
      userService.getUserByEmail.mockResolvedValue(null);

      await expect(
        service.forgotPassword('missing@example.com'),
      ).rejects.toMatchObject({
        status: 404,
        message: 'email does not exist',
      });
    });
  });

  describe('resetPassword', () => {
    const resetRecord = buildPasswordResetRecord({
      email: manager.email,
    });

    beforeEach(() => {
      tx.user.update.mockResolvedValue({});
      tx.passwordResetToken.delete.mockResolvedValue({});
      tx.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    });

    it('hashes the new password, updates the user, and deletes the token', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(resetRecord);
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.hashPassword.mockResolvedValue('new-hash');

      await expect(
        service.resetPassword(resetRecord.token, 'new-password'),
      ).resolves.toEqual({ message: expect.any(String) });

      expect(passwordService.hashPassword).toHaveBeenCalledWith('new-password');
      expect(tx.user.update).toHaveBeenCalledWith({
        where: { email: resetRecord.email },
        data: { password: 'new-hash' },
      });
      expect(tx.passwordResetToken.delete).toHaveBeenCalledWith({
        where: { email: resetRecord.email },
      });
    });

    it('returns 400 for an invalid token', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(null);

      await expect(
        service.resetPassword('invalid-token', 'new-password'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns 400 and deletes an expired token', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue({
        ...resetRecord,
        expiry: new Date(Date.now() - 1000),
      });
      prisma.passwordResetToken.delete.mockResolvedValue({});

      await expect(
        service.resetPassword(resetRecord.token, 'new-password'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.passwordResetToken.delete).toHaveBeenCalledWith({
        where: { email: resetRecord.email },
      });
    });

    it('returns 403 for a Staff account', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue({
        ...resetRecord,
        email: staff.email,
      });
      prisma.user.findUnique.mockResolvedValue(staff);

      await expect(
        service.resetPassword(resetRecord.token, 'new-password'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns 404 when the reset token points to a missing user', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(resetRecord);
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.resetPassword(resetRecord.token, 'new-password'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is single use: a consumed token cannot be reused', async () => {
      prisma.passwordResetToken.findFirst
        .mockResolvedValueOnce(resetRecord)
        .mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.hashPassword.mockResolvedValue('new-hash');

      await service.resetPassword(resetRecord.token, 'new-password');

      await expect(
        service.resetPassword(resetRecord.token, 'new-password'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('revokes refresh sessions after a password reset', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(resetRecord);
      prisma.user.findUnique.mockResolvedValue(manager);
      passwordService.hashPassword.mockResolvedValue('new-hash');

      await service.resetPassword(resetRecord.token, 'new-password');

      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: manager.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('refresh', () => {
    const refreshRecord = buildRefreshTokenRecord({
      userId: manager.id,
    });

    beforeEach(() => {
      prisma.refreshToken.findUnique.mockResolvedValue(refreshRecord);
      prisma.user.findUnique.mockResolvedValue(manager);
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      prisma.refreshToken.create.mockResolvedValue({});
      jwtService.signAsync.mockResolvedValue('new-access-token');
    });

    it('rotates the token pair and marks the old refresh token as used', async () => {
      const result = await service.refresh('raw-refresh-token');

      expect(result.token).toBe('new-access-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.refreshToken).not.toBe('raw-refresh-token');
      expect(prisma.refreshToken.findUnique).toHaveBeenCalled();
      const lookup = JSON.stringify(
        prisma.refreshToken.findUnique.mock.calls[0]?.[0],
      );
      expect(lookup).not.toContain('raw-refresh-token');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: refreshRecord.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });

    it('rejects reuse of an old refresh token and revokes the token family', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        ...refreshRecord,
        revokedAt: new Date(),
      });

      await expect(service.refresh('reused-token')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: refreshRecord.familyId, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('rejects and revokes an expired refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        ...refreshRecord,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.refresh('expired-token')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    });

    it('rejects unknown or malformed refresh tokens', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(service.refresh('unknown-token')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects a refresh token belonging to a deleted user and revokes it', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.refresh('orphaned-token')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    });

    it('reflects a role change in the new access token', async () => {
      prisma.user.findUnique.mockResolvedValue(admin);

      await service.refresh('raw-refresh-token');

      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: admin.id,
          role: UserRole.ADMIN,
          orgId: organization.id,
        }),
        expect.anything(),
      );
    });

    it('keeps other sessions independent', async () => {
      await service.refresh('raw-refresh-token');

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: manager.id } }),
      );
    });

    it('allows exactly one of two concurrent refreshes to succeed', async () => {
      prisma.refreshToken.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });

      const results = await Promise.allSettled([
        service.refresh('raw-refresh-token'),
        service.refresh('raw-refresh-token'),
      ]);

      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        results.filter((result) => result.status === 'rejected'),
      ).toHaveLength(1);
    });

    it('does not accept an access token as a refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        service.refresh('access-token-value'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes the current refresh session', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.logout(manager.id, 'raw-refresh-token'),
      ).resolves.toEqual({ message: expect.any(String) });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          userId: manager.id,
          tokenHash: hashRefreshToken('raw-refresh-token'),
          revokedAt: null,
        },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('is idempotent when the session is already revoked', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.logout(manager.id, 'already-revoked-token'),
      ).resolves.toEqual({ message: expect.any(String) });
    });

    it('does not revoke other sessions', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await service.logout(manager.id, 'raw-refresh-token');

      const where = prisma.refreshToken.updateMany.mock.calls[0]?.[0]?.where;
      expect(where).toMatchObject({ userId: manager.id });
      expect(where?.tokenHash).toBe(hashRefreshToken('raw-refresh-token'));
    });

    it('revokes all sessions when no refresh token is supplied', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      await service.logout(manager.id);

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: manager.id, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });
});
