import type { Organization } from '../../generated/prisma/client.js';

export function buildOrganization(
  overrides: Partial<Organization> = {},
): Organization {
  return {
    id: 'org-1',
    name: 'Acme Health',
    email: 'org@example.com',
    phone: '1234567890',
    location: 'Lagos',
    availability: 'weekdays',
    openingTime: null,
    closingTime: null,
    orgCode: 'ACME1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}
