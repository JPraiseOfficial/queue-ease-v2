import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { MockFn } from '../../../test/mocks/prisma.mock.js';
import {
  OrganizationService,
  type OrganizationTransaction,
} from './organization.service.js';

describe('OrganizationService.createOrganization', () => {
  let service: OrganizationService;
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

  const organization = { id: 'org-1', ...data };

  beforeEach(() => {
    service = new OrganizationService({} as PrismaService);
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
