import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import {
  createPrismaMock,
  type PrismaMock,
} from '../../../test/mocks/prisma.mock.js';
import { buildService } from '../../../test/factories/service.factory.js';
import { ServiceService } from './service.service.js';

describe('ServiceService', () => {
  let service: ServiceService;
  let prisma: PrismaMock;

  const orgId = 'org-1';
  const otherOrgId = 'org-2';
  const serviceRecord = buildService({ id: 'service-1', orgId });
  const otherService = buildService({
    id: 'service-2',
    orgId: otherOrgId,
    code: 'OTHER',
    queuePrefix: 'OTH',
  });

  const createData = {
    name: 'General Service',
    description: 'General customer service',
    code: 'GEN',
    department: 'General',
    queuePrefix: 'GEN',
    avgTime: 5,
    dailyCapacity: '50',
    maxQueueSize: '100',
    openingTime: '09:00',
    closingTime: '17:00',
    openingDays: ['Monday', 'Tuesday'],
  };

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new ServiceService(prisma as unknown as PrismaService);
  });

  describe('createService', () => {
    beforeEach(() => {
      prisma.service.findFirst.mockResolvedValue(null);
      prisma.service.create.mockResolvedValue(serviceRecord);
    });

    it('creates a service under the caller organization', async () => {
      const result = await service.createService(orgId, createData);

      expect(prisma.service.create).toHaveBeenCalledWith({
        data: {
          name: createData.name,
          description: createData.description,
          code: createData.code,
          department: createData.department,
          queuePrefix: createData.queuePrefix,
          avgTime: createData.avgTime,
          dailyCapacity: createData.dailyCapacity,
          maxQueueSize: createData.maxQueueSize,
          openingTime: createData.openingTime,
          closingTime: createData.closingTime,
          openingDays: createData.openingDays,
          orgId,
        },
      });
      expect(result).toEqual(serviceRecord);
    });

    it('rejects a duplicate code in the same organization without creating', async () => {
      prisma.service.findFirst.mockResolvedValueOnce({
        id: 'existing-service',
      });

      await expect(
        service.createService(orgId, createData),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.service.findFirst).toHaveBeenCalledTimes(1);
      expect(prisma.service.create).not.toHaveBeenCalled();
    });

    it('rejects a duplicate queue prefix in the same organization without creating', async () => {
      prisma.service.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing-service' });

      await expect(
        service.createService(orgId, createData),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.service.create).not.toHaveBeenCalled();
    });

    it('allows the same code and prefix in a different organization', async () => {
      await service.createService(otherOrgId, createData);

      expect(prisma.service.findFirst).toHaveBeenNthCalledWith(1, {
        where: { code: createData.code, orgId: otherOrgId },
      });
      expect(prisma.service.findFirst).toHaveBeenNthCalledWith(2, {
        where: { queuePrefix: createData.queuePrefix, orgId: otherOrgId },
      });
      expect(prisma.service.create).toHaveBeenCalledTimes(1);
    });

    it('propagates database creation failures', async () => {
      prisma.service.create.mockRejectedValue(new Error('database down'));

      await expect(service.createService(orgId, createData)).rejects.toThrow(
        'database down',
      );
    });
  });

  describe('getService', () => {
    it('returns a service owned by the requesting organization', async () => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);

      await expect(
        service.getService(serviceRecord.id, orgId),
      ).resolves.toEqual(serviceRecord);
      expect(prisma.service.findUnique).toHaveBeenCalledWith({
        where: { id: serviceRecord.id },
      });
    });

    it('throws NotFoundException for an unknown service', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(service.getService('missing', orgId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('throws ForbiddenException for another organization service', async () => {
      prisma.service.findUnique.mockResolvedValue(otherService);

      await expect(
        service.getService(otherService.id, orgId),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('getAllServices', () => {
    it('filters by organization and orders by name ascending', async () => {
      prisma.service.findMany.mockResolvedValue([serviceRecord]);

      await expect(service.getAllServices(orgId)).resolves.toEqual([
        serviceRecord,
      ]);
      expect(prisma.service.findMany).toHaveBeenCalledWith({
        where: { orgId },
        orderBy: { name: 'asc' },
      });
    });

    it('returns an empty array when no services exist', async () => {
      prisma.service.findMany.mockResolvedValue([]);

      await expect(service.getAllServices(orgId)).resolves.toEqual([]);
    });
  });

  describe('updateService', () => {
    beforeEach(() => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.service.findFirst.mockResolvedValue(null);
      prisma.service.update.mockResolvedValue(serviceRecord);
    });

    it('updates an owned service', async () => {
      const result = await service.updateService(serviceRecord.id, orgId, {
        name: 'Renamed Service',
      });

      expect(prisma.service.update).toHaveBeenCalledWith({
        where: { id: serviceRecord.id },
        data: { name: 'Renamed Service' },
      });
      expect(result).toEqual(serviceRecord);
    });

    it('throws NotFoundException for an unknown service without updating', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(
        service.updateService('missing', orgId, { name: 'Renamed' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.service.update).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException for another organization service without updating', async () => {
      prisma.service.findUnique.mockResolvedValue(otherService);

      await expect(
        service.updateService(otherService.id, orgId, { name: 'Renamed' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.service.update).not.toHaveBeenCalled();
    });

    it('rejects changing the code to another service code in the same organization', async () => {
      prisma.service.findFirst
        .mockResolvedValueOnce({ id: 'existing-service' })
        .mockResolvedValueOnce(null);

      await expect(
        service.updateService(serviceRecord.id, orgId, { code: 'TAKEN' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.service.update).not.toHaveBeenCalled();
    });

    it('rejects changing the prefix to another service prefix in the same organization', async () => {
      prisma.service.findFirst.mockResolvedValueOnce({
        id: 'existing-service',
      });

      await expect(
        service.updateService(serviceRecord.id, orgId, { queuePrefix: 'TAK' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.service.update).not.toHaveBeenCalled();
    });

    it('allows a service to keep its own code and prefix', async () => {
      prisma.service.findFirst.mockResolvedValue(null);

      await service.updateService(serviceRecord.id, orgId, {
        code: serviceRecord.code,
        queuePrefix: serviceRecord.queuePrefix,
      });

      expect(prisma.service.findFirst).toHaveBeenNthCalledWith(1, {
        where: {
          code: serviceRecord.code,
          orgId,
          id: { not: serviceRecord.id },
        },
      });
      expect(prisma.service.findFirst).toHaveBeenNthCalledWith(2, {
        where: {
          queuePrefix: serviceRecord.queuePrefix,
          orgId,
          id: { not: serviceRecord.id },
        },
      });
      expect(prisma.service.update).toHaveBeenCalledTimes(1);
    });

    it('does not run uniqueness checks when code and prefix are omitted', async () => {
      await service.updateService(serviceRecord.id, orgId, { name: 'Renamed' });

      expect(prisma.service.findFirst).not.toHaveBeenCalled();
      expect(prisma.service.update).toHaveBeenCalledTimes(1);
    });

    it('propagates database update failures', async () => {
      prisma.service.update.mockRejectedValue(new Error('database down'));

      await expect(
        service.updateService(serviceRecord.id, orgId, { name: 'Renamed' }),
      ).rejects.toThrow('database down');
    });
  });

  describe('deleteService', () => {
    beforeEach(() => {
      prisma.service.findUnique.mockResolvedValue(serviceRecord);
      prisma.service.delete.mockResolvedValue(serviceRecord);
    });

    it('deletes an owned service', async () => {
      await service.deleteService(serviceRecord.id, orgId);

      expect(prisma.service.delete).toHaveBeenCalledWith({
        where: { id: serviceRecord.id },
      });
      expect(prisma.service.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for an unknown service without deleting', async () => {
      prisma.service.findUnique.mockResolvedValue(null);

      await expect(
        service.deleteService('missing', orgId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.service.delete).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException for another organization service without deleting', async () => {
      prisma.service.findUnique.mockResolvedValue(otherService);

      await expect(
        service.deleteService(otherService.id, orgId),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.service.delete).not.toHaveBeenCalled();
    });

    it('propagates database delete failures', async () => {
      prisma.service.delete.mockRejectedValue(new Error('database down'));

      await expect(
        service.deleteService(serviceRecord.id, orgId),
      ).rejects.toThrow('database down');
    });
  });
});
