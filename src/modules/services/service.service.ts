import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { CreateServiceDto } from './dto/create-service.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';

@Injectable()
export class ServiceService {
  constructor(private readonly prisma: PrismaService) {}

  async createService(orgId: string, data: CreateServiceDto) {
    const existingCode = await this.prisma.service.findFirst({
      where: { code: data.code, orgId },
    });
    if (existingCode) {
      throw new ConflictException('Service with this code already exists');
    }

    const existingPrefix = await this.prisma.service.findFirst({
      where: { queuePrefix: data.queuePrefix, orgId },
    });
    if (existingPrefix) {
      throw new ConflictException(
        'Service with this queue prefix already exists',
      );
    }

    return this.prisma.service.create({
      data: {
        name: data.name,
        description: data.description,
        code: data.code,
        department: data.department,
        queuePrefix: data.queuePrefix,
        avgTime: data.avgTime,
        dailyCapacity: data.dailyCapacity,
        maxQueueSize: data.maxQueueSize,
        openingTime: data.openingTime,
        closingTime: data.closingTime,
        openingDays: data.openingDays,
        orgId,
      },
    });
  }

  async getService(id: string, orgId: string) {
    const service = await this.prisma.service.findUnique({ where: { id } });
    if (!service) throw new NotFoundException('Service not found');
    if (service.orgId !== orgId)
      throw new ForbiddenException('Unauthorized access');
    return service;
  }

  getAllServices(orgId: string) {
    return this.prisma.service.findMany({
      where: { orgId },
      orderBy: { name: 'asc' },
    });
  }

  async updateService(id: string, orgId: string, data: UpdateServiceDto) {
    await this.getService(id, orgId);

    if (data.code) {
      const existingCode = await this.prisma.service.findFirst({
        where: { code: data.code, orgId, id: { not: id } },
      });
      if (existingCode) {
        throw new ConflictException('Service with this code already exists');
      }
    }

    if (data.queuePrefix) {
      const existingPrefix = await this.prisma.service.findFirst({
        where: { queuePrefix: data.queuePrefix, orgId, id: { not: id } },
      });
      if (existingPrefix) {
        throw new ConflictException(
          'Service with this queue prefix already exists',
        );
      }
    }

    return this.prisma.service.update({ where: { id }, data });
  }

  async deleteService(id: string, orgId: string): Promise<void> {
    await this.getService(id, orgId);
    await this.prisma.service.delete({ where: { id } });
  }
}
