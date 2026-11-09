import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import axios from 'axios';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import { CreateStaffDto } from './dto/create-staff.dto.js';
import { UpdateStaffDto } from './dto/update-staff.dto.js';

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async createStaff(orgId: string, data: CreateStaffDto) {
    const existingStaff = await this.prisma.staff.findFirst({
      where: { OR: [{ email: data.email }, { phone: data.phone }] },
    });
    if (existingStaff) {
      throw new ConflictException('Staff Email or Phone already exists');
    }

    const service = await this.prisma.service.findUnique({
      where: { id: data.serviceId },
    });
    if (!service || service.orgId !== orgId) {
      throw new NotFoundException('Service not found for organization!');
    }

    const saltRounds = Number(process.env.BCRYPT_SALT ?? 10);
    if (!Number.isInteger(saltRounds) || saltRounds < 4) {
      throw new Error('BCRYPT_SALT must be an integer of at least 4');
    }
    const { password, ...staffData } = data;
    const staff = await this.prisma.staff.create({
      data: {
        ...staffData,
        password: await bcrypt.hash(password, saltRounds),
        orgId,
      },
    });
    return this.withoutPassword(staff);
  }

  async getAllStaff(orgId: string) {
    const staff = await this.prisma.staff.findMany({
      where: { orgId },
      include: { service: true },
    });
    return staff.map((member) => this.withoutPassword(member));
  }

  async getStaff(id: string, orgId: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id },
      include: { service: true },
    });
    if (!staff) throw new NotFoundException('Staff not found');
    if (staff.orgId !== orgId)
      throw new ForbiddenException('Unauthorized access');
    return this.withoutPassword(staff);
  }

  async updateStaff(id: string, user: AuthenticatedUser, data: UpdateStaffDto) {
    const target = await this.prisma.staff.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Staff not found');
    if (target.orgId !== user.orgId) {
      throw new ForbiddenException('Unauthorized access');
    }
    if (
      user.role === 'admin' &&
      user.id !== target.id &&
      target.role !== 'staff'
    ) {
      throw new ForbiddenException(
        'Admin cannot edit profile of another Admin or Owner',
      );
    }

    const changedEmail =
      data.email !== undefined && data.email !== target.email
        ? data.email
        : undefined;
    const ownerOrAdmin = target.role === 'owner' || target.role === 'admin';
    const updateData: UpdateStaffDto & { isEmailVerified?: boolean } =
      Object.assign({}, data);

    if (changedEmail !== undefined && ownerOrAdmin) {
      await this.sendVerificationEmail(
        changedEmail,
        target.name,
        jwt.sign(
          { id: target.id },
          this.requiredEnvironmentVariable('JWT_SECRET'),
          { expiresIn: '24h' },
        ),
      );
      updateData.isEmailVerified = false;
    }

    const updated = await this.prisma.staff.update({
      where: { id },
      data: updateData,
    });
    return this.withoutPassword(updated);
  }

  async deleteStaff(id: string, user: AuthenticatedUser): Promise<void> {
    const target = await this.prisma.staff.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Staff not found');
    if (target.orgId !== user.orgId) {
      throw new ForbiddenException('Unauthorized access');
    }
    if (user.role === 'admin' && target.role !== 'staff') {
      throw new ForbiddenException(
        'Admin cannot delete another Admin or Owner',
      );
    }
    await this.prisma.staff.delete({ where: { id } });
  }

  async viewProfile(id: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id },
      include: { service: true },
    });
    if (!staff) throw new NotFoundException('Staff not found');
    return this.withoutPassword(staff);
  }

  async changeRole(id: string, user: AuthenticatedUser, data: ChangeRoleDto) {
    const target = await this.prisma.staff.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Staff not found');
    if (target.orgId !== user.orgId) {
      throw new ForbiddenException('Unauthorized access');
    }
    if (user.role === 'admin' && target.role !== 'staff') {
      throw new ForbiddenException("Admin cannot change owner's role");
    }
    const updated = await this.prisma.staff.update({
      where: { id },
      data: { role: data.role },
    });
    return this.withoutPassword(updated);
  }

  private withoutPassword<T extends { password: string }>(staff: T) {
    const { password: _password, ...staffWithoutPassword } = staff;
    return staffWithoutPassword;
  }

  private async sendVerificationEmail(
    email: string,
    name: string,
    token: string,
  ): Promise<void> {
    const appUrl = this.requiredEnvironmentVariable('APP_URL');
    const sender = this.requiredEnvironmentVariable('BREVO_SENDER');
    const apiKey = this.requiredEnvironmentVariable('BREVO_API_KEY');
    const verificationLink = `${appUrl}/api/auth/verify-email?token=${token}`;

    await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        sender: { name: 'QueueEase', email: sender },
        to: [{ email, name }],
        subject: 'Verify your email address',
        htmlContent: `<h2>Hi ${name},</h2><p>Please verify your email address using the link below:</p><a href="${verificationLink}">Verify Email</a><p>This link expires in 24 hours.</p>`,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey,
        },
      },
    );
  }

  private requiredEnvironmentVariable(name: string): string {
    const value = process.env[name];
    if (!value) {
      throw new Error(`Missing Environment Variable: ${name}`);
    }
    return value;
  }
}
