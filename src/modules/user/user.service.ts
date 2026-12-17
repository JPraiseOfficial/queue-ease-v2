import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PasswordService } from '../../common/services/password.service.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { UserRole } from '../../../generated/prisma/enums.js';
import type { BaseUserDto } from './dto/create-user.dto.js';
import { ChangeRoleDto } from './dto/change-role.dto.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

export type UserTransaction = Pick<Prisma.TransactionClient, 'user'>;

@Injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
  ) {}

  async createUserAsManager(
    data: BaseUserDto,
    orgId: string,
    tx: UserTransaction,
  ) {
    const existingEmail = await tx.user.findUnique({
      where: { email: data.email },
    });
    if (existingEmail) {
      throw new ConflictException('User with this email already exists!');
    }

    const existingPhone = await tx.user.findUnique({
      where: { phone: data.phone },
    });
    if (existingPhone) {
      throw new ConflictException('User with this phone already exists!');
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
    const existingEmail = await this.prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existingEmail) {
      throw new ConflictException('User with this email already exists!');
    }

    const existingPhone = await this.prisma.user.findUnique({
      where: { phone: data.phone },
    });
    if (existingPhone) {
      throw new ConflictException('User with this phone already exists!');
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

    if (data.serviceId) {
      const service = await this.prisma.service.findUnique({
        where: { id: data.serviceId },
      });
      if (!service || service.orgId !== target.orgId) {
        throw new NotFoundException('Service not found for organization!');
      }
    }

    if (data.phone) {
      const existingPhone = await this.prisma.user.findFirst({
        where: { phone: data.phone, id: { not: id } },
      });
      if (existingPhone) {
        throw new ConflictException('User with this phone already exists!');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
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
}
