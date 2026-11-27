import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../../generated/prisma/enums.js';

export const ROLES = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);
