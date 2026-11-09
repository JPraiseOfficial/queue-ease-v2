import type { Request } from 'express';

export type AuthenticatedUser = {
  id: string;
  role: 'owner' | 'admin' | 'staff';
  orgId: string;
  serviceId: string | null;
};

export type AuthenticatedRequest = Request & {
  user: AuthenticatedUser;
};
