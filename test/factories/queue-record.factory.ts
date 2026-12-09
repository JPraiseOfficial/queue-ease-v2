import type { QueueRecord } from '../../generated/prisma/client.js';

export function startOfUtcDay(date: Date = new Date()): Date {
  const utcDay = new Date(date);
  utcDay.setUTCHours(0, 0, 0, 0);
  return utcDay;
}

export function buildQueueRecord(
  overrides: Partial<QueueRecord> = {},
): QueueRecord {
  return {
    id: 'queue-record-1',
    date: startOfUtcDay(new Date('2026-01-01T00:00:00.000Z')),
    orgId: 'org-1',
    serviceId: 'service-1',
    totalTicketsDisbursed: 0,
    noOfTicketsServed: 0,
    noOfnoShowTickets: 0,
    ...overrides,
  };
}
