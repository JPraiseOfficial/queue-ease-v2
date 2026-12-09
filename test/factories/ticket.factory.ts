import { TicketStatus } from '../../src/common/enums/ticket-status.enum.js';
import type { Ticket } from '../../generated/prisma/client.js';

export function buildTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'ticket-1',
    name: 'Jane Customer',
    phone: '08012345678',
    orgId: 'org-1',
    serviceId: 'service-1',
    source: 'web',
    ticketNo: 'GEN-001',
    status: TicketStatus.PENDING,
    handledByUser: null,
    handledAt: null,
    completedAt: null,
    waitTime: null,
    timeSpent: null,
    createdAt: new Date('2026-01-01T09:00:00.000Z'),
    updatedAt: new Date('2026-01-01T09:00:00.000Z'),
    ...overrides,
  };
}
