import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UserService } from '../user/user.service.js';
import bcrypt from 'bcryptjs';
import { AuthenticatedUser } from '../../common/types/authenticated-request.js';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class AuthService {
  constructor(
    private userService: UserService,
    private jwtService: JwtService,
  ) {}

  async login(email: string, pass: string) {
    const user = await this.userService.getUserByEmail(email);
    if (!user || !(await bcrypt.compare(pass, user.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Generate JWT Token here
    const payload: AuthenticatedUser = {
      id: user.id,
      role: user.role,
      orgId: user.orgId,
      serviceId: user.serviceId,
    };
    await this.jwtService.signAsync(payload);

    const { password, ...result } = user;
    return result;
  }

  async generateJWTToken(payload: AuthenticatedUser) {
    await this.jwtService.signAsync(payload, {
      expiresIn: '24h',
    });
  }
}
