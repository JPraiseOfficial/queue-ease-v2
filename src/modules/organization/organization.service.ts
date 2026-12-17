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
      const existingName = await this.prisma.organization.findFirst({
        where: { name: data.name, id: { not: id } },
      });

      if (existingName) {
        throw new ConflictException(
          'Organization with this name already exists',
        );
      }
    }

    if (data.orgCode) {
      const existingCode = await this.prisma.organization.findFirst({
        where: { orgCode: data.orgCode, id: { not: id } },
      });

      if (existingCode) {
        throw new ConflictException(
          'Organization with this code already exists',
        );
      }
    }

    return this.prisma.organization.update({ where: { id }, data });
  }
}
