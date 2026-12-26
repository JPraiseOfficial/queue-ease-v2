import { SetMetadata } from '@nestjs/common';

const TEN_MINUTES = 10 * 60_000;
const ONE_HOUR = 60 * 60_000;

export const RATE_LIMIT_TRACKER_KEY = 'rateLimitTrackers';

export interface RateLimitThrottle {
  ttl: number;
  limit: number;
}

export type RateLimitTrackerKind = 'ip' | 'email' | 'phone';

export interface RateLimitPolicy {
  readonly throttle: {
    readonly medium: RateLimitThrottle;
    readonly long: RateLimitThrottle;
  };
  readonly trackers?: readonly RateLimitTrackerKind[];
}

export const RATE_LIMIT_POLICIES = {
  login: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 15 },
      long: { ttl: ONE_HOUR, limit: 50 },
    },
    trackers: ['ip', 'email'],
  },
  signup: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 5 },
      long: { ttl: ONE_HOUR, limit: 10 },
    },
    trackers: ['ip'],
  },
  forgotPassword: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 3 },
      long: { ttl: ONE_HOUR, limit: 5 },
    },
    trackers: ['email'],
  },
  resetPassword: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 3 },
      long: { ttl: ONE_HOUR, limit: 5 },
    },
    trackers: ['ip'],
  },
  verifyEmail: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 5 },
      long: { ttl: ONE_HOUR, limit: 10 },
    },
    trackers: ['ip'],
  },
  resendVerification: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 3 },
      long: { ttl: ONE_HOUR, limit: 5 },
    },
  },
  refresh: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 20 },
      long: { ttl: ONE_HOUR, limit: 120 },
    },
    trackers: ['ip'],
  },
  ticketCreate: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 5 },
      long: { ttl: ONE_HOUR, limit: 10 },
    },
    trackers: ['ip', 'phone'],
  },
  ticketByOrg: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 10 },
      long: { ttl: ONE_HOUR, limit: 30 },
    },
    trackers: ['ip'],
  },
  pendingTickets: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 5 },
      long: { ttl: ONE_HOUR, limit: 15 },
    },
    trackers: ['ip', 'phone'],
  },
  predictionJoin: {
    throttle: {
      medium: { ttl: TEN_MINUTES, limit: 5 },
      long: { ttl: ONE_HOUR, limit: 15 },
    },
    trackers: ['ip'],
  },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitPolicyName = keyof typeof RATE_LIMIT_POLICIES;

export const RATE_LIMIT_SKIP_POLICIES = {
  whatsappWebhook: {
    medium: true,
    long: true,
  },
} as const;

export const RateLimitTrackers = (trackers: readonly RateLimitTrackerKind[]) =>
  SetMetadata(RATE_LIMIT_TRACKER_KEY, trackers);
