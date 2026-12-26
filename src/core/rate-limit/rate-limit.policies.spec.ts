import type { ExecutionContext, Type } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { AuthController } from '../../modules/auth/auth.controller.js';
import { MlPredictionController } from '../../modules/ml-prediction/ml-prediction.controller.js';
import { QueueController } from '../../modules/queue/queue.controller.js';
import { TicketController } from '../../modules/ticket/ticket.controller.js';
import { WhatsAppController } from '../../modules/whatsapp/whatsapp.controller.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import {
  RATE_LIMIT_GLOBAL_THROTTLERS,
  RATE_LIMIT_LONG_LIMIT,
  RATE_LIMIT_LONG_TTL,
  RATE_LIMIT_MEDIUM_LIMIT,
  RATE_LIMIT_MEDIUM_TTL,
} from './rate-limit.module.js';
import {
  RATE_LIMIT_POLICIES,
  RATE_LIMIT_TRACKER_KEY,
  type RateLimitPolicy,
  type RateLimitPolicyName,
} from './rate-limit.policies.js';

type Handler = (...args: any[]) => unknown;

const handlerOf = (controller: Type<unknown>, method: string): Handler =>
  (controller.prototype as Record<string, unknown>)[method] as Handler;

interface RouteCase {
  name: string;
  handler: Handler;
  controller: Type<unknown>;
  policyName: RateLimitPolicyName;
  request?: Record<string, unknown>;
}

const ROUTE_CASES: RouteCase[] = [
  {
    name: 'POST /api/auth/login',
    handler: handlerOf(AuthController, 'signIn'),
    controller: AuthController,
    policyName: 'login',
    request: { body: { email: 'jane@example.com' } },
  },
  {
    name: 'POST /api/auth/signup',
    handler: handlerOf(AuthController, 'signup'),
    controller: AuthController,
    policyName: 'signup',
  },
  {
    name: 'POST /api/auth/forgot-password',
    handler: handlerOf(AuthController, 'forgotPassword'),
    controller: AuthController,
    policyName: 'forgotPassword',
    request: { body: { email: 'jane@example.com' } },
  },
  {
    name: 'POST /api/auth/reset-password',
    handler: handlerOf(AuthController, 'resetPassword'),
    controller: AuthController,
    policyName: 'resetPassword',
    request: { query: { token: 'reset-token' } },
  },
  {
    name: 'GET /api/auth/verify-email',
    handler: handlerOf(AuthController, 'verifyEmail'),
    controller: AuthController,
    policyName: 'verifyEmail',
    request: { query: { token: 'verify-token' } },
  },
  {
    name: 'POST /api/auth/resend-verification',
    handler: handlerOf(AuthController, 'resendVerification'),
    controller: AuthController,
    policyName: 'resendVerification',
    request: { user: { id: 'user-resend' } },
  },
  {
    name: 'POST /api/auth/refresh',
    handler: handlerOf(AuthController, 'refresh'),
    controller: AuthController,
    policyName: 'refresh',
    request: { body: { refreshToken: 'refresh-token' } },
  },
  {
    name: 'POST /api/ticket/create',
    handler: handlerOf(TicketController, 'createTicket'),
    controller: TicketController,
    policyName: 'ticketCreate',
    request: { body: { phone: '08012345678' } },
  },
  {
    name: 'POST /api/ticket/pending',
    handler: handlerOf(TicketController, 'getTodayPendingTickets'),
    controller: TicketController,
    policyName: 'pendingTickets',
    request: { body: { phone: '08012345678', name: 'Jane Doe' } },
  },
  {
    name: 'POST /api/ticket/:orgCode',
    handler: handlerOf(TicketController, 'getOrgServices'),
    controller: TicketController,
    policyName: 'ticketByOrg',
    request: { params: { orgCode: 'QCLINIC1' } },
  },
  {
    name: 'POST /api/prediction/join',
    handler: handlerOf(MlPredictionController, 'citizenJoinQueue'),
    controller: MlPredictionController,
    policyName: 'predictionJoin',
    request: { user: { id: 'user-1' } },
  },
];

describe('RateLimit policies', () => {
  const ip = '203.0.113.5';
  const reflector = new Reflector();
  let increment: ReturnType<typeof vi.fn>;
  let guard: RateLimitGuard;

  const createGuard = () =>
    new RateLimitGuard(
      {
        throttlers: RATE_LIMIT_GLOBAL_THROTTLERS.map((throttler) => ({
          ...throttler,
        })),
        generateKey: (
          _context: ExecutionContext,
          tracker: string,
          name: string,
        ) => `${name}:${tracker}`,
      },
      { increment } as unknown as ThrottlerStorage,
      reflector,
    );

  const createContext = (
    handler: Handler,
    controller: Type<unknown>,
    request: Record<string, unknown> = {},
  ) => {
    const req = { ip, body: {}, query: {}, headers: {}, ...request };
    const res = { header: vi.fn(), getHeader: vi.fn() };
    const context = {
      getHandler: () => handler,
      getClass: () => controller,
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext;
    return { context };
  };

  beforeEach(async () => {
    increment = vi.fn().mockResolvedValue({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    guard = createGuard();
    await guard.onModuleInit();
  });

  it.each(ROUTE_CASES)(
    '$name uses the $policyName policy',
    async ({ handler, controller, policyName, request }) => {
      const policy: RateLimitPolicy = RATE_LIMIT_POLICIES[policyName];
      const appliedTrackers = reflector.getAllAndOverride(
        RATE_LIMIT_TRACKER_KEY,
        [handler, controller],
      );

      expect(appliedTrackers).toEqual(policy.trackers);

      const { context } = createContext(handler, controller, request);
      await guard.canActivate(context);

      const bucketCount = policy.trackers?.length ?? 1;
      expect(increment).toHaveBeenCalledTimes(bucketCount * 2);

      const mediumCalls = increment.mock.calls.filter(
        ([, , , , name]) => name === 'medium',
      );
      const longCalls = increment.mock.calls.filter(
        ([, , , , name]) => name === 'long',
      );

      expect(mediumCalls).toHaveLength(bucketCount);
      expect(longCalls).toHaveLength(bucketCount);
      for (const [, ttl, limit, blockDuration] of mediumCalls) {
        expect({ ttl, limit, blockDuration }).toEqual({
          ttl: policy.throttle.medium.ttl,
          limit: policy.throttle.medium.limit,
          blockDuration: policy.throttle.medium.ttl,
        });
      }
      for (const [, ttl, limit, blockDuration] of longCalls) {
        expect({ ttl, limit, blockDuration }).toEqual({
          ttl: policy.throttle.long.ttl,
          limit: policy.throttle.long.limit,
          blockDuration: policy.throttle.long.ttl,
        });
      }
    },
  );

  it('skips both throttlers for the WhatsApp webhook', async () => {
    const handler = handlerOf(WhatsAppController, 'handleWebhook');
    const { context } = createContext(handler, WhatsAppController, {
      body: {},
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(increment).not.toHaveBeenCalled();
  });

  it('inherits global defaults on routes without a policy decorator', async () => {
    const handler = handlerOf(QueueController, 'overallQueueLiveStatus');
    const { context } = createContext(handler, QueueController, {
      user: { id: 'user-1' },
    });

    await guard.canActivate(context);

    expect(increment).toHaveBeenCalledTimes(2);
    expect(increment).toHaveBeenNthCalledWith(
      1,
      'medium:user-1',
      RATE_LIMIT_MEDIUM_TTL,
      RATE_LIMIT_MEDIUM_LIMIT,
      RATE_LIMIT_MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      'long:user-1',
      RATE_LIMIT_LONG_TTL,
      RATE_LIMIT_LONG_LIMIT,
      RATE_LIMIT_LONG_TTL,
      'long',
    );
  });
});
