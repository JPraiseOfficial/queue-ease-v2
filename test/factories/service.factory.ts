import type { Service } from '../../generated/prisma/client.js';

export function buildService(overrides: Partial<Service> = {}): Service {
  return {
    id: 'service-1',
    name: 'General Service',
    description: 'General customer service',
    code: 'GEN',
    orgId: 'org-1',
    department: 'General',
    queuePrefix: 'GEN',
    avgTime: 5,
    dailyCapacity: '50',
    maxQueueSize: '100',
    openingTime: '09:00',
    closingTime: '17:00',
    openingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}
