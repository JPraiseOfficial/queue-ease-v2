export interface PendingTicketSummary {
  organization: string;
  service: string;
  ticketNo: string;
  status: string;
  createdAt: Date;
  peopleInLine: number;
  estimatedWaitTime: number;
}

export interface PendingTicketRow {
  id: string;
  orgId: string;
  serviceId: string;
  ticketNo: string;
  status: string;
  createdAt: Date;
  organization: { name: string };
  service: { name: string; avgTime: number };
}
