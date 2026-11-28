import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { PasswordService } from '../../common/services/password.service.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { OrganizationService } from '../organization/organization.service.js';
import { UserService } from '../user/user.service.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { SignupDto } from './dto/signup.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly userService: UserService,
    private readonly organizationService: OrganizationService,
    private readonly jwtService: JwtService,
    private readonly passwordService: PasswordService,
  ) {}

  async signup(data: SignupDto) {
    const { user, organization } = await this.prisma.$transaction(
      async (tx) => {
        const organization = await this.organizationService.createOrganization(
          data.organization,
          tx,
        );
        const user = await this.userService.createUserAsManager(
          data.user,
          organization.id,
          tx,
        );
        return { user, organization };
      },
    );

    const verificationToken = await this.jwtService.signAsync(
      { id: user.id },
      { expiresIn: '24h' },
    );
    await this.userService.sendVerificationEmail(
      user.email,
      user.name,
      verificationToken,
    );

    const token = await this.generateJWTToken({
      id: user.id,
      role: user.role,
      orgId: organization.id,
      serviceId: user.serviceId,
    });

    return { token, user, organization };
  }

  async login(email: string, password: string) {
    const user = await this.userService.getUserByEmail(email);
    if (
      !user ||
      !(await this.passwordService.verifyPassword(password, user.password))
    ) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload: AuthenticatedUser = {
      id: user.id,
      role: user.role,
      orgId: user.organization.id,
      serviceId: user.serviceId,
    };
    const token = await this.generateJWTToken(payload);

    const { password: _password, ...safeUser } = user;
    return { token, user: safeUser };
  }

  async changePassword(userId: string, data: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User account not found');
    }
    if (
      !(await this.passwordService.verifyPassword(
        data.oldPassword,
        user.password,
      ))
    ) {
      throw new UnauthorizedException('Invalid old password');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password: await this.passwordService.hashPassword(data.newPassword),
      },
    });
    return { message: 'Password updated successfully' };
  }

  private async generateJWTToken(payload: AuthenticatedUser): Promise<string> {
    return this.jwtService.signAsync(
      {
        ...payload,
        serviceId: payload.role === UserRole.STAFF ? payload.serviceId : null,
      },
      {
        expiresIn: '24h',
      },
    );
  }
}
