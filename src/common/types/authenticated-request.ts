import type { Request } from 'express';
import type { UserRole } from '../../../generated/prisma/enums.js';

export type AuthenticatedUser = {
  id: string;
  role: UserRole;
  orgId: string;
  serviceId: string | null;
};

export type AuthenticatedRequest = Request & {
  user: AuthenticatedUser;
};