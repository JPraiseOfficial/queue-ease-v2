import type { Request } from 'express';
import type { UserRole } from '../../../generated/prisma/enums.js';

export interface AuthenticatedUser {
  id: string;
  role: UserRole;
  orgId: string;
  serviceId: string | null;
}

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
};