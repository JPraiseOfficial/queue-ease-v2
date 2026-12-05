import { ConflictException } from '@nestjs/common';
import { PasswordService } from '../../common/services/password.service.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import {
  createPrismaMock,
  type MockFn,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import { buildManager } from '../../../test/factories/user.factory.js';
import { buildOrganization as buildOrg } from '../../../test/factories/organization.factory.js';
import { UserService, type UserTransaction } from './user.service.js';

describe('UserService auth-critical behaviour', () => {
  let service: UserService;
  let prisma: PrismaMock;
  let passwordService: {
    hashPassword: MockFn;
  };
  let tx: {
    user: {
      findUnique: MockFn;
      create: MockFn;
    };
  };

  const organization = buildOrg();
  const manager = buildManager({
    organization,
    orgId: organization.id,
  });
  const organizationId = organization.id;
  const data = {
    name: manager.name,
    email: manager.email,
    phone: manager.phone,
    password: 'plain-password',
  };

  const createdUser = {
    ...manager,
    password: 'hashed-password',
  };

  beforeEach(() => {
    prisma = createPrismaMock();
    passwordService = { hashPassword: vi.fn() };
    passwordService.hashPassword.mockResolvedValue('hashed-password');

    service = new UserService(
      prisma as unknown as PrismaService,
      passwordService as unknown as PasswordService,
    );

    tx = {
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
    };
    tx.user.create.mockResolvedValue(createdUser);
  });

  function runCreateUserAsManager() {
    return service.createUserAsManager(
      data,
      organizationId,
      tx as unknown as UserTransaction,
    );
  }

  describe('createUserAsManager', () => {
    it('detects an existing email or phone before creating the user', async () => {
      tx.user.findUnique.mockResolvedValue({ id: 'existing-user' });

      await expect(runCreateUserAsManager()).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.user.create).not.toHaveBeenCalled();
    });

    it('forces Manager, hashes the password, and sets service/verification defaults', async () => {
      await runCreateUserAsManager();

      expect(tx.user.findUnique).toHaveBeenNthCalledWith(1, {
        where: { email: data.email },
      });
      expect(tx.user.findUnique).toHaveBeenNthCalledWith(2, {
        where: { phone: data.phone },
      });
      expect(passwordService.hashPassword).toHaveBeenCalledWith(data.password);
      expect(tx.user.create).toHaveBeenCalledWith({
        data: {
          name: data.name,
          email: data.email,
          phone: data.phone,
          password: 'hashed-password',
          role: UserRole.MANAGER,
          orgId: organizationId,
          serviceId: null,
          isEmailVerified: false,
        },
      });
    });

    it('returns the user without its password', async () => {
      const result = await runCreateUserAsManager();

      expect(result).not.toHaveProperty('password');
      expect(result).toMatchObject({
        id: createdUser.id,
        role: UserRole.MANAGER,
      });
    });

    it('uses the supplied transaction client', async () => {
      await runCreateUserAsManager();

      expect(tx.user.findUnique).toHaveBeenCalledTimes(2);
      expect(tx.user.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('getUserByEmail', () => {
    it('returns null for an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.getUserByEmail('missing@example.com'),
      ).resolves.toBeNull();
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'missing@example.com' },
        include: { organization: true },
      });
    });

    it('returns the stored user with its organization for authentication', async () => {
      prisma.user.findUnique.mockResolvedValue(manager);

      const result = await service.getUserByEmail(data.email);

      expect(result).toEqual(manager);
      expect(result?.password).toBe('stored-hash');
      expect(result?.organization).toEqual(organization);
    });
  });
});
