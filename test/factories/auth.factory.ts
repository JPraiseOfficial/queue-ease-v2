import type { SignupDto } from '../../src/modules/auth/dto/signup.dto.js';
import { buildOrganization } from './organization.factory.js';
import { buildManager } from './user.factory.js';

export function buildSignupDto(
  overrides: {
    user?: Partial<SignupDto['user']>;
    organization?: Partial<SignupDto['organization']>;
  } = {},
): SignupDto {
  const manager = buildManager();
  const organization = buildOrganization();

  return {
    user: {
      name: manager.name,
      email: manager.email,
      phone: manager.phone,
      password: 'plain-password',
      ...overrides.user,
    },
    organization: {
      name: organization.name,
      email: organization.email,
      phone: organization.phone,
      location: organization.location,
      availability: organization.availability as 'weekdays',
      orgCode: organization.orgCode,
      ...overrides.organization,
    },
  };
}

export type PasswordResetRecord = {
  id: string;
  email: string;
  token: string;
  expiry: Date;
  createdAt: Date;
};

export function buildPasswordResetRecord(
  overrides: Partial<PasswordResetRecord> = {},
): PasswordResetRecord {
  return {
    id: 'reset-1',
    email: 'manager@example.com',
    token: 'reset-token',
    expiry: new Date(Date.now() + 30 * 60 * 1000),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

export type RefreshTokenRecord = {
  id: string;
  tokenHash: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
};

export function buildRefreshTokenRecord(
  overrides: Partial<RefreshTokenRecord> = {},
): RefreshTokenRecord {
  return {
    id: 'refresh-1',
    tokenHash: 'hashed-refresh-token',
    userId: 'manager-1',
    familyId: 'family-1',
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    revokedAt: null,
    ...overrides,
  };
}
