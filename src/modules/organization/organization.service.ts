import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { CreateOrganizationDto } from './dto/create-organization.dto.js';
import type { UpdateOrganizationDto } from './dto/update-organization.dto.js';

export type OrganizationTransaction = Pick<
  Prisma.TransactionClient,
  'organization'
>;

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrganization(
    data: CreateOrganizationDto,
    tx: OrganizationTransaction,
  ) {
    const existingName = await tx.organization.findUnique({
      where: { name: data.name },
    });
    if (existingName) {
      throw new ConflictException(
        'Organization with this name already exists!',
      );
    }

    const existingCode = await tx.organization.findUnique({
      where: { orgCode: data.orgCode },
    });
    if (existingCode) {
      throw new ConflictException(
        'Organization with this code already exists!',
      );
    }

    return tx.organization.create({ data });
  }

  async getOrganization(id: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization;
  }

  async updateOrganization(id: string, data: UpdateOrganizationDto) {
    if (data.name) {
      const existing = await this.prisma.organization.findUnique({
        where: { name: data.name },
      });

      if (existing && existing.id !== id) {
        throw new ConflictException(
          'Organization with this name already exists',
        );
      }
    }

    try {
      return await this.prisma.organization.update({ where: { id }, data });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Organization does not exist.');
      }
      throw error;
    }
  }

  async deleteOrganization(id: string): Promise<void> {
    try {
      await this.prisma.organization.delete({ where: { id } });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Organization does not exist.');
      }
      throw error;
    }
  }
}
