import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PasswordService } from '../../common/services/password.service.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import {
  createPrismaMock,
  type MockFn,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import {
  buildAdmin,
  buildManager,
  buildStaff,
} from '../../../test/factories/user.factory.js';
import { buildOrganization as buildOrg } from '../../../test/factories/organization.factory.js';
import { buildService } from '../../../test/factories/service.factory.js';
import { UserService, type UserTransaction } from './user.service.js';

describe('UserService', () => {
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
  const otherOrganization = buildOrg({
    id: 'org-2',
    name: 'Other Org',
    orgCode: 'OTHER1',
  });
  const serviceRecord = buildService({ orgId: organization.id });
  const otherService = buildService({
    id: 'service-2',
    orgId: otherOrganization.id,
  });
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

  const createUserData = {
    name: 'Desk Staff',
    email: 'staff@example.com',
    phone: '08012345678',
    password: 'plain-password',
    role: UserRole.STAFF,
    serviceId: serviceRecord.id,
  };

  const createdStaff = buildStaff({
    ...createUserData,
    orgId: organizationId,
    organization,
    service: serviceRecord,
    password: 'hashed-password',
  });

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
    it('detects an existing email before creating the user', async () => {
      tx.user.findUnique.mockResolvedValueOnce({ id: 'existing-user' });

      await expect(runCreateUserAsManager()).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.user.findUnique).toHaveBeenCalledTimes(1);
      expect(tx.user.create).not.toHaveBeenCalled();
    });

    it('detects an existing phone before creating the user', async () => {
      tx.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing-user' });

      await expect(runCreateUserAsManager()).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.user.create).not.toHaveBeenCalled();
    });

    it('forces Manager, hashes the password, and sets service/verification defaults', async () => {
      await runCreateUserAsManager();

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

    it('propagates a password-hashing failure without creating a user', async () => {
      passwordService.hashPassword.mockRejectedValue(new Error('hash failed'));

      await expect(runCreateUserAsManager()).rejects.toThrow('hash failed');
      expect(tx.user.create).not.toHaveBeenCalled();
    });

    it('propagates a database creation failure', async () => {
      tx.user.create.mockRejectedValue(new Error('database down'));

      await expect(runCreateUserAsManager()).rejects.toThrow('database down');
    });
  });

  describe('createUser', () => {
    function runCreateUser() {
      return service.createUser(organizationId, createUserData);
    }

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.user.create.mockResolvedValue(createdStaff);
    });

    it('creates a staff user with the requested organization and service', async () => {
      const result = await runCreateUser();

      expect(prisma.service.findUnique).toHaveBeenCalledWith({
        where: { id: serviceRecord.id },
      });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          ...createUserData,
          password: 'hashed-password',
          orgId: organizationId,
        },
      });
      expect(result).toMatchObject({
        id: createdStaff.id,
        role: UserRole.STAFF,
        orgId: organizationId,
        serviceId: serviceRecord.id,
      });
    });

    it('creates an admin user with the requested organization and service', async () => {
      const createdAdmin = {
        ...buildAdmin({
          email: createUserData.email,
          phone: createUserData.phone,
          orgId: organizationId,
          organization,
        }),
        password: 'hashed-password',
      };
      prisma.user.create.mockResolvedValue(createdAdmin);

      const result = await service.createUser(organizationId, {
        ...createUserData,
        role: UserRole.ADMIN,
      });

      expect(result).toMatchObject({ role: UserRole.ADMIN });
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ role: UserRole.ADMIN }),
        }),
      );
    });

    it('rejects a duplicate email without creating a user', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'existing-user' });

      await expect(runCreateUser()).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.service.findUnique).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects a duplicate phone without creating a user', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing-user' });

      await expect(runCreateUser()).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.service.findUnique).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects a missing service without creating a user', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(runCreateUser()).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects a service from another organization without creating a user', async () => {
      prisma.service.findUnique.mockResolvedValue(otherService);

      await expect(runCreateUser()).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('hashes the password and never returns it', async () => {
      const result = await runCreateUser();

      expect(passwordService.hashPassword).toHaveBeenCalledWith(
        createUserData.password,
      );
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ password: 'hashed-password' }),
        }),
      );
      expect(result).not.toHaveProperty('password');
    });

    it('propagates a password-hashing failure without creating a user', async () => {
      passwordService.hashPassword.mockRejectedValue(new Error('hash failed'));

      await expect(runCreateUser()).rejects.toThrow('hash failed');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('propagates a database creation failure', async () => {
      prisma.user.create.mockRejectedValue(new Error('database down'));

      await expect(runCreateUser()).rejects.toThrow('database down');
    });
  });

  describe('getAllUsers', () => {
    it('returns only users in the organization with service data and no password', async () => {
      prisma.user.findMany.mockResolvedValue([createdStaff]);

      const result = await service.getAllUsers(organizationId);

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { orgId: organizationId },
        include: { service: true },
      });
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ service: serviceRecord });
      expect(result[0]).not.toHaveProperty('password');
    });

    it('returns an empty array when there are no users', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await expect(service.getAllUsers(organizationId)).resolves.toEqual([]);
    });
  });

  describe('getUser', () => {
    it('returns the user with service data and no password', async () => {
      prisma.user.findUnique.mockResolvedValue(createdStaff);

      const result = await service.getUser(createdStaff.id, organizationId);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: createdStaff.id },
        include: { service: true },
      });
      expect(result).toMatchObject({ service: serviceRecord });
      expect(result).not.toHaveProperty('password');
    });

    it('throws NotFoundException for an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.getUser('missing', organizationId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws ForbiddenException for another organization user', async () => {
      prisma.user.findUnique.mockResolvedValue(createdStaff);

      await expect(
        service.getUser(createdStaff.id, otherOrganization.id),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('viewProfile', () => {
    it('returns the requested user without a password', async () => {
      prisma.user.findUnique.mockResolvedValue(createdStaff);

      const result = await service.viewProfile(createdStaff.id);

      expect(result).toMatchObject({ service: serviceRecord });
      expect(result).not.toHaveProperty('password');
    });

    it('throws NotFoundException for an unknown profile', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.viewProfile('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateUser', () => {
    const target = buildStaff({
      id: 'staff-1',
      orgId: organizationId,
      organization,
    });
    const actor = {
      id: manager.id,
      role: UserRole.MANAGER,
      orgId: organizationId,
      serviceId: null,
    };
    const adminActor = {
      id: 'admin-1',
      role: UserRole.ADMIN,
      orgId: organizationId,
      serviceId: null,
    };
    const updated = { ...target, name: 'Updated Staff' };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(target);
      prisma.user.update.mockResolvedValue({
        ...updated,
        password: 'stored-hash',
      });
    });

    it('updates an authorized user and returns no password', async () => {
      const result = await service.updateUser(target.id, actor, {
        name: 'Updated Staff',
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: target.id },
        data: { name: 'Updated Staff' },
      });
      expect(result).not.toHaveProperty('password');
    });

    it('throws NotFoundException for a missing target without updating', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.updateUser('missing', actor, { name: 'Updated' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException for an organization mismatch without updating', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        orgId: otherOrganization.id,
      });

      await expect(
        service.updateUser(target.id, actor, { name: 'Updated' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects an admin editing another admin or manager without updating', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        role: UserRole.MANAGER,
      });

      await expect(
        service.updateUser(target.id, adminActor, { name: 'Updated' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('allows an admin to edit a staff member', async () => {
      await service.updateUser(target.id, adminActor, {
        name: 'Updated Staff',
      });

      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('allows an admin to edit itself', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        id: adminActor.id,
        role: UserRole.ADMIN,
      });

      await service.updateUser(adminActor.id, adminActor, {
        name: 'Updated Admin',
      });

      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('does not look up a service when serviceId is omitted', async () => {
      await service.updateUser(target.id, actor, { name: 'Updated Staff' });

      expect(prisma.service.findUnique).not.toHaveBeenCalled();
    });

    it('accepts a same-organization service', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);

      await service.updateUser(target.id, actor, {
        serviceId: serviceRecord.id,
      });

      expect(prisma.service.findUnique).toHaveBeenCalledWith({
        where: { id: serviceRecord.id },
      });
      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('rejects a missing service without updating', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(
        service.updateUser(target.id, actor, { serviceId: 'missing' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a cross-organization service without updating', async () => {
      prisma.service.findUnique.mockResolvedValue(otherService);

      await expect(
        service.updateUser(target.id, actor, { serviceId: otherService.id }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a phone reserved by another user without updating', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'other-user' });

      await expect(
        service.updateUser(target.id, actor, { phone: '08099999999' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('propagates database update failures', async () => {
      prisma.user.update.mockRejectedValue(new Error('database down'));

      await expect(
        service.updateUser(target.id, actor, { name: 'Updated Staff' }),
      ).rejects.toThrow('database down');
    });
  });

  describe('deleteUser', () => {
    const target = buildStaff({
      id: 'staff-1',
      orgId: organizationId,
      organization,
    });
    const actor = {
      id: manager.id,
      role: UserRole.MANAGER,
      orgId: organizationId,
      serviceId: null,
    };
    const adminActor = {
      id: 'admin-1',
      role: UserRole.ADMIN,
      orgId: organizationId,
      serviceId: null,
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(target);
      prisma.user.delete.mockResolvedValue(target);
    });

    it('deletes an authorized target', async () => {
      await service.deleteUser(target.id, actor);

      expect(prisma.user.delete).toHaveBeenCalledWith({
        where: { id: target.id },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a missing target without deleting', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.deleteUser('missing', actor)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.user.delete).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException for an organization mismatch', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        orgId: otherOrganization.id,
      });

      await expect(service.deleteUser(target.id, actor)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.user.delete).not.toHaveBeenCalled();
    });

    it('rejects an admin deleting another admin or manager', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        role: UserRole.MANAGER,
      });

      await expect(
        service.deleteUser(target.id, adminActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.delete).not.toHaveBeenCalled();
    });

    it('allows an admin to delete a staff member', async () => {
      await service.deleteUser(target.id, adminActor);

      expect(prisma.user.delete).toHaveBeenCalledTimes(1);
    });

    it('propagates database delete failures', async () => {
      prisma.user.delete.mockRejectedValue(new Error('database down'));

      await expect(service.deleteUser(target.id, actor)).rejects.toThrow(
        'database down',
      );
    });
  });

  describe('changeRole', () => {
    const target = buildStaff({
      id: 'staff-1',
      orgId: organizationId,
      organization,
    });
    const actor = {
      id: manager.id,
      role: UserRole.MANAGER,
      orgId: organizationId,
      serviceId: null,
    };
    const adminActor = {
      id: 'admin-1',
      role: UserRole.ADMIN,
      orgId: organizationId,
      serviceId: null,
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(target);
      prisma.user.update.mockResolvedValue({
        ...target,
        role: UserRole.ADMIN,
        password: 'stored-hash',
      });
    });

    it('updates an eligible same-organization target without a password', async () => {
      const result = await service.changeRole(target.id, actor, {
        role: UserRole.ADMIN,
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: target.id },
        data: { role: UserRole.ADMIN },
      });
      expect(result).not.toHaveProperty('password');
    });

    it('throws NotFoundException for a missing target without updating', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.changeRole('missing', actor, { role: UserRole.ADMIN }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException for an organization mismatch', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        orgId: otherOrganization.id,
      });

      await expect(
        service.changeRole(target.id, actor, { role: UserRole.ADMIN }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects an admin changing a non-staff target', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        role: UserRole.MANAGER,
      });

      await expect(
        service.changeRole(target.id, adminActor, { role: UserRole.ADMIN }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('allows an admin to change a staff member', async () => {
      await service.changeRole(target.id, adminActor, {
        role: UserRole.ADMIN,
      });

      expect(prisma.user.update).toHaveBeenCalledTimes(1);
    });

    it('propagates database update failures', async () => {
      prisma.user.update.mockRejectedValue(new Error('database down'));

      await expect(
        service.changeRole(target.id, actor, { role: UserRole.ADMIN }),
      ).rejects.toThrow('database down');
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
