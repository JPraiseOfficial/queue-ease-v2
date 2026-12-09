export const TicketStatus = {
  PENDING: 'pending',
  ONGOING: 'ongoing',
  COMPLETED: 'completed',
  NO_SHOW: 'noShow',
} as const;

export type TicketStatusType = (typeof TicketStatus)[keyof typeof TicketStatus];

export const TERMINAL_TICKET_STATUSES = [
  TicketStatus.COMPLETED,
  TicketStatus.NO_SHOW,
] as const;

export type TerminalTicketStatus = (typeof TERMINAL_TICKET_STATUSES)[number];
