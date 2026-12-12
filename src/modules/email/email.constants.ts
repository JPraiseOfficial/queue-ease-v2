import type { JobsOptions } from 'bullmq';

export const EMAIL_JOB_NAMES = {
  VERIFICATION: 'send-verification-email',
  PASSWORD_RESET: 'send-password-reset-email',
} as const;

export const EMAIL_JOB_LABELS: Record<string, string> = {
  [EMAIL_JOB_NAMES.VERIFICATION]: 'verification email',
  [EMAIL_JOB_NAMES.PASSWORD_RESET]: 'password reset email',
};

export const EMAIL_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 2_000,
  },
  removeOnComplete: { count: 1_000 },
  removeOnFail: { count: 5_000 },
} satisfies JobsOptions;
