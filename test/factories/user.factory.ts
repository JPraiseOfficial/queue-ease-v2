import type {
  Organization,
  Service,
  User,
} from '../../generated/prisma/client.js';
import { UserRole } from '../../generated/prisma/enums.js';
import { buildOrganization } from './organization.factory.js';

export type UserWithOrganization = User & {
  organization: Organization;
  service?: Service | null;
};

export function buildUser(
  overrides: Partial<UserWithOrganization> = {},
): UserWithOrganization {
  const organization = overrides.organization ?? buildOrganization();

  return {
    id: 'user-1',
    name: 'Account Manager',
    email: 'manager@example.com',
    phone: '12345678901',
    password: 'stored-hash',
    role: UserRole.MANAGER,
    isVerified: false,
    isEmailVerified: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    orgId: organization.id,
    serviceId: null,
    organization,
    ...overrides,
  };
}

export function buildManager(
  overrides: Partial<UserWithOrganization> = {},
): UserWithOrganization {
  return buildUser({
    id: 'manager-1',
    name: 'Account Manager',
    email: 'manager@example.com',
    role: UserRole.MANAGER,
    ...overrides,
  });
}

export function buildAdmin(
  overrides: Partial<UserWithOrganization> = {},
): UserWithOrganization {
  return buildUser({
    id: 'admin-1',
    name: 'Admin User',
    email: 'admin@example.com',
    role: UserRole.ADMIN,
    ...overrides,
  });
}

export function buildStaff(
  overrides: Partial<UserWithOrganization> = {},
): UserWithOrganization {
  return buildUser({
    id: 'staff-1',
    name: 'Desk Staff',
    email: 'staff@example.com',
    role: UserRole.STAFF,
    serviceId: 'service-1',
    ...overrides,
  });
}

export function toPublicUser(user: UserWithOrganization) {
  const { password: _password, ...publicUser } = user;
  return publicUser;
}
