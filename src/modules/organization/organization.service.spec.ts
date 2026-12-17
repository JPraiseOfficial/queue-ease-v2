import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import {
  createPrismaMock,
  type MockFn,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import { buildOrganization } from '../../../test/factories/organization.factory.js';
import {
  OrganizationService,
  type OrganizationTransaction,
} from './organization.service.js';

describe('OrganizationService', () => {
  let service: OrganizationService;
  let prisma: PrismaMock;
  let tx: {
    organization: {
      findUnique: MockFn;
      create: MockFn;
    };
  };

  const data = {
    name: 'Acme Health',
    email: 'org@example.com',
    phone: '1234567890',
    location: 'Lagos',
    availability: 'weekdays' as const,
    orgCode: 'ACME1',
  };

  const organization = buildOrganization({ id: 'org-1', ...data });

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new OrganizationService(prisma as unknown as PrismaService);
    tx = {
      organization: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      },
    };
    tx.organization.create.mockResolvedValue(organization);
  });

  function runCreateOrganization() {
    return service.createOrganization(
      data,
      tx as unknown as OrganizationTransaction,
    );
  }

  describe('createOrganization', () => {
    it('creates the organization inside the supplied transaction', async () => {
      const result = await runCreateOrganization();

      expect(tx.organization.findUnique).toHaveBeenNthCalledWith(1, {
        where: { name: data.name },
      });
      expect(tx.organization.findUnique).toHaveBeenNthCalledWith(2, {
        where: { orgCode: data.orgCode },
      });
      expect(tx.organization.create).toHaveBeenCalledWith({ data });
      expect(result).toEqual(organization);
    });

    it('rejects a duplicate organization name', async () => {
      tx.organization.findUnique.mockResolvedValueOnce({ id: 'existing-org' });

      await expect(runCreateOrganization()).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.organization.create).not.toHaveBeenCalled();
    });

    it('rejects a duplicate organization code', async () => {
      tx.organization.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing-org' });

      await expect(runCreateOrganization()).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.organization.create).not.toHaveBeenCalled();
    });

    it('propagates organization creation failures', async () => {
      tx.organization.create.mockRejectedValue(new Error('database down'));

      await expect(runCreateOrganization()).rejects.toThrow('database down');
    });
  });

  describe('getOrganization', () => {
    it('returns the matching organization', async () => {
      prisma.organization.findUnique.mockResolvedValue(organization);

      await expect(service.getOrganization(organization.id)).resolves.toEqual(
        organization,
      );
      expect(prisma.organization.findUnique).toHaveBeenCalledWith({
        where: { id: organization.id },
      });
    });

    it('throws NotFoundException for an unknown organization', async () => {
      prisma.organization.findUnique.mockResolvedValue(null);

      await expect(service.getOrganization('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateOrganization', () => {
    const updated = { ...organization, name: 'Acme Health Renamed' };

    it('applies supplied fields and returns the updated organization', async () => {
      prisma.organization.findFirst.mockResolvedValue(null);
      prisma.organization.update.mockResolvedValue(updated);

      const result = await service.updateOrganization(organization.id, {
        name: updated.name,
        location: 'Abuja',
      });

      expect(prisma.organization.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({
          name: updated.name,
          id: { not: organization.id },
        }),
      });
      expect(prisma.organization.update).toHaveBeenCalledWith({
        where: { id: organization.id },
        data: { name: updated.name, location: 'Abuja' },
      });
      expect(result).toEqual(updated);
    });

    it('skips uniqueness lookups when no unique fields are supplied', async () => {
      prisma.organization.update.mockResolvedValue(updated);

      await service.updateOrganization(organization.id, { location: 'Abuja' });

      expect(prisma.organization.findFirst).not.toHaveBeenCalled();
      expect(prisma.organization.update).toHaveBeenCalledTimes(1);
    });

    it('rejects a name used by a different organization without updating', async () => {
      prisma.organization.findFirst.mockResolvedValue({ id: 'other-org' });

      await expect(
        service.updateOrganization(organization.id, { name: 'Taken' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.organization.update).not.toHaveBeenCalled();
    });

    it('allows an organization to keep its own name', async () => {
      prisma.organization.findFirst.mockResolvedValue(null);
      prisma.organization.update.mockResolvedValue(organization);

      await expect(
        service.updateOrganization(organization.id, {
          name: organization.name,
        }),
      ).resolves.toEqual(organization);

      expect(prisma.organization.update).toHaveBeenCalledWith({
        where: { id: organization.id },
        data: { name: organization.name },
      });
    });

    it('rejects an orgCode used by a different organization without updating', async () => {
      prisma.organization.findFirst.mockResolvedValue({ id: 'other-org' });

      await expect(
        service.updateOrganization(organization.id, { orgCode: 'TAKEN' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.organization.update).not.toHaveBeenCalled();
    });

    it('propagates database update failures', async () => {
      prisma.organization.findFirst.mockResolvedValue(null);
      prisma.organization.update.mockRejectedValue(new Error('database down'));

      await expect(
        service.updateOrganization(organization.id, { location: 'Abuja' }),
      ).rejects.toThrow('database down');
    });
  });
});
