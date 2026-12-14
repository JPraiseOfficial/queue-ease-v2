import type { JobsOptions } from 'bullmq';

export const WHATSAPP_JOB_NAMES = {
  INCOMING_MESSAGE: 'incoming-message',
} as const;

export const WHATSAPP_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2_000,
  },
  removeOnComplete: 1_000,
  removeOnFail: 1_000,
} satisfies JobsOptions;

export const WHATSAPP_SESSION_KEY_PREFIX = 'bot:session:';
export const WHATSAPP_SESSION_TTL_SECONDS = 1_800;

// Used as a best-effort dedupe window when a ticket was created but the
// session write failed before the job completed.
export const WHATSAPP_TICKET_DEDUPE_WINDOW_MS = 60 * 1_000;

export function whatsappSessionKey(from: string): string {
  return `${WHATSAPP_SESSION_KEY_PREFIX}${from}`;
}

export function whatsappJobId(messageId: string): string {
  return `msg-${messageId}`;
}
