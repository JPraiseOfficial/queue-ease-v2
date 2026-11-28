import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '../../../generated/prisma/enums.js';
import { PasswordService } from '../../common/services/password.service.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { OrganizationService } from '../organization/organization.service.js';
import { UserService } from '../user/user.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    $transaction: ReturnType<typeof vi.fn>;
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let userService: {
    createUserAsManager: ReturnType<typeof vi.fn>;
    getUserByEmail: ReturnType<typeof vi.fn>;
    sendVerificationEmail: ReturnType<typeof vi.fn>;
  };
  let organizationService: {
    createOrganization: ReturnType<typeof vi.fn>;
  };
  let jwtService: { signAsync: ReturnType<typeof vi.fn> };
  let passwordService: {
    hashPassword: ReturnType<typeof vi.fn>;
    verifyPassword: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn(),
      user: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    };
    userService = {
      createUserAsManager: vi.fn(),
      getUserByEmail: vi.fn(),
      sendVerificationEmail: vi.fn(),
    };
    organizationService = { createOrganization: vi.fn() };
    jwtService = { signAsync: vi.fn() };
    passwordService = {
      hashPassword: vi.fn(),
      verifyPassword: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: UserService, useValue: userService },
        { provide: OrganizationService, useValue: organizationService },
        { provide: JwtService, useValue: jwtService },
        { provide: PasswordService, useValue: passwordService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('creates the organization and Manager user inside one transaction', async () => {
    const transaction = {};
    const organization = { id: 'org-1', name: 'Acme' };
    const user = {
      id: 'user-1',
      name: 'Account Manager',
      email: 'manager@example.com',
      role: UserRole.MANAGER,
      orgId: organization.id,
      serviceId: null,
    };
    const signup = {
      user: {
        name: user.name,
        email: user.email,
        phone: '12345678901',
        password: 'password',
      },
      organization: {
        name: organization.name,
        email: 'org@example.com',
        phone: '1234567890',
        location: 'Somewhere',
        availability: 'weekdays' as const,
        orgCode: 'ACME',
      },
    };

    prisma.$transaction.mockImplementation(async (callback) =>
      callback(transaction),
    );
    organizationService.createOrganization.mockResolvedValue(organization);
    userService.createUserAsManager.mockResolvedValue(user);
    userService.sendVerificationEmail.mockResolvedValue(undefined);
    jwtService.signAsync
      .mockResolvedValueOnce('verification-token')
      .mockResolvedValueOnce('session-token');

    const result = await service.signup(signup);

    expect(organizationService.createOrganization).toHaveBeenCalledWith(
      signup.organization,
      transaction,
    );
    expect(userService.createUserAsManager).toHaveBeenCalledWith(
      signup.user,
      organization.id,
      transaction,
    );
    expect(userService.sendVerificationEmail).toHaveBeenCalledWith(
      user.email,
      user.name,
      'verification-token',
    );
    expect(result).toEqual({ token: 'session-token', user, organization });
  });

  it('returns a JWT and organization with the user on login', async () => {
    const user = {
      id: 'user-1',
      email: 'manager@example.com',
      password: 'stored-hash',
      role: UserRole.MANAGER,
      orgId: 'org-1',
      serviceId: null,
      organization: { id: 'org-1', name: 'Acme' },
    };
    userService.getUserByEmail.mockResolvedValue(user);
    passwordService.verifyPassword.mockResolvedValue(true);
    jwtService.signAsync.mockResolvedValue('session-token');

    const result = await service.login(user.email, 'correct password');

    expect(passwordService.verifyPassword).toHaveBeenCalledWith(
      'correct password',
      'stored-hash',
    );
    expect(result).toEqual({
      token: 'session-token',
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        orgId: user.orgId,
        serviceId: user.serviceId,
        organization: user.organization,
      },
    });
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      {
        id: user.id,
        role: UserRole.MANAGER,
        orgId: user.organization.id,
        serviceId: null,
      },
      { expiresIn: '24h' },
    );
  });

  it('changes the authenticated user password in the Auth service', async () => {
    const data = { oldPassword: 'old password', newPassword: 'new password' };
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      password: 'old-hash',
    });
    passwordService.verifyPassword.mockResolvedValue(true);
    passwordService.hashPassword.mockResolvedValue('new-hash');
    prisma.user.update.mockResolvedValue({});

    await expect(service.changePassword('user-1', data)).resolves.toEqual({
      message: 'Password updated successfully',
    });
    expect(passwordService.verifyPassword).toHaveBeenCalledWith(
      data.oldPassword,
      'old-hash',
    );
    expect(passwordService.hashPassword).toHaveBeenCalledWith(data.newPassword);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { password: 'new-hash' },
    });
  });

  it('rejects a password change when the existing password is incorrect', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      password: 'old-hash',
    });
    passwordService.verifyPassword.mockResolvedValue(false);

    await expect(
      service.changePassword('user-1', {
        oldPassword: 'wrong password',
        newPassword: 'new password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(passwordService.hashPassword).not.toHaveBeenCalled();
  });

  it('reports a missing account when changing its password', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.changePassword('user-1', {
        oldPassword: 'old password',
        newPassword: 'new password',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(passwordService.verifyPassword).not.toHaveBeenCalled();
  });
});
