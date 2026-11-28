import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';

@Injectable()
export class PasswordService {
  async hashPassword(password: string): Promise<string> {
    const saltRounds = Number(process.env.BCRYPT_SALT ?? 10);
    if (!Number.isInteger(saltRounds) || saltRounds < 4) {
      throw new Error('BCRYPT_SALT must be an integer of at least 4');
    }
    return bcrypt.hash(password, saltRounds);
  }

  verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(password, passwordHash);
  }
}
