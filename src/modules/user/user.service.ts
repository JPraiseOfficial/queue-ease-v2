import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PasswordService } from '../../common/services/password.service.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import type { BaseUserDto } from './dto/create-user.dto.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

@Injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
  ) {}

  async createUserAsManager(
    data: BaseUserDto,
    orgId: string,
    tx: Prisma.TransactionClient,
  ) {
    const existingUser = await tx.user.findFirst({
      where: { OR: [{ email: data.email }, { phone: data.phone }] },
    });
    if (existingUser) {
      throw new ConflictException('User Email or Phone already exists!');
    }

    const { password, ...userData } = data;
    const user = await tx.user.create({
      data: {
        ...userData,
        password: await this.passwordService.hashPassword(password),
        role: UserRole.MANAGER,
        orgId,
        serviceId: null,
        isEmailVerified: false,
      },
    });
    return this.withoutPassword(user);
  }

  async createUser(orgId: string, data: CreateUserDto) {
    const existingUser = await this.prisma.user.findFirst({
      where: { OR: [{ email: data.email }, { phone: data.phone }] },
    });
    if (existingUser) {
      throw new ConflictException('User Email or Phone already exists');
    }

    const service = await this.prisma.service.findUnique({
      where: { id: data.serviceId },
    });
    if (!service || service.orgId !== orgId) {
      throw new NotFoundException('Service not found for organization!');
    }

    const { password, ...userData } = data;
    const user = await this.prisma.user.create({
      data: {
        ...userData,
        password: await this.passwordService.hashPassword(password),
        orgId,
      },
    });
    return this.withoutPassword(user);
  }

  async getAllUsers(orgId: string) {
    const users = await this.prisma.user.findMany({
      where: { orgId },
      include: { service: true },
    });
    return users.map((member) => this.withoutPassword(member));
  }

  async getUser(id: string, orgId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { service: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.orgId !== orgId)
      throw new ForbiddenException('Unauthorized access');
    return this.withoutPassword(user);
  }

  // THis function is for authentication by passport in the Auth module. It doesn't have a controller.
  async getUserByEmail(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { organization: true },
    });
    if (!user) return null;
    else return user;
  }

  async updateUser(id: string, user: AuthenticatedUser, data: UpdateUserDto) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('User not found');
    if (target.orgId !== user.orgId) {
      throw new ForbiddenException('Unauthorized access');
    }
    if (
      user.role === UserRole.ADMIN &&
      user.id !== target.id &&
      target.role !== UserRole.STAFF
    ) {
      throw new ForbiddenException(
        'Admin cannot edit profile of another Admin or Manager',
      );
    }

    const changedEmail =
      data.email !== undefined && data.email !== target.email
        ? data.email
        : undefined;
    const managerOrAdmin =
      target.role === UserRole.MANAGER || target.role === UserRole.ADMIN;
    const updateData: UpdateUserDto & { isEmailVerified?: boolean } =
      Object.assign({}, data);

    if (changedEmail !== undefined && managerOrAdmin) {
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

    const updated = await this.prisma.user.update({
      where: { id },
      data: updateData,
    });
    return this.withoutPassword(updated);
  }

  async deleteUser(id: string, user: AuthenticatedUser): Promise<void> {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('User not found');
    if (target.orgId !== user.orgId) {
      throw new ForbiddenException('Unauthorized access');
    }
    if (user.role === UserRole.ADMIN && target.role !== UserRole.STAFF) {
      throw new ForbiddenException(
        'Admin cannot delete another Admin or Manager',
      );
    }
    await this.prisma.user.delete({ where: { id } });
  }

  async viewProfile(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { service: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return this.withoutPassword(user);
  }

  async changeRole(id: string, user: AuthenticatedUser, data: ChangeRoleDto) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('User not found');
    if (target.orgId !== user.orgId) {
      throw new ForbiddenException('Unauthorized access');
    }
    if (user.role === UserRole.ADMIN && target.role !== UserRole.STAFF) {
      throw new ForbiddenException("Admin cannot change a Manager's role");
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { role: data.role },
    });
    return this.withoutPassword(updated);
  }

  private withoutPassword<T extends { password: string }>(user: T) {
    const { password: _password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  async sendVerificationEmail(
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
