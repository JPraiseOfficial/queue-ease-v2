import type { ExecutionContext, Type } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  SkipThrottle,
  Throttle,
  ThrottlerException,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { hashRateLimitValue, RateLimitGuard } from './rate-limit.guard.js';
import {
  RATE_LIMIT_GLOBAL_THROTTLERS,
  RATE_LIMIT_LONG_LIMIT,
  RATE_LIMIT_LONG_TTL,
  RATE_LIMIT_MEDIUM_LIMIT,
  RATE_LIMIT_MEDIUM_TTL,
} from './rate-limit.module.js';
import { RateLimitTrackers } from './rate-limit.policies.js';

const MEDIUM_TTL = 11_000;
const MEDIUM_LIMIT = 3;
const LONG_TTL = 22_000;
const LONG_LIMIT = 7;

const TEST_THROTTLE = {
  medium: { ttl: MEDIUM_TTL, limit: MEDIUM_LIMIT },
  long: { ttl: LONG_TTL, limit: LONG_LIMIT },
};

class TestController {
  @Throttle(TEST_THROTTLE)
  overrideOnly() {}

  @Throttle(TEST_THROTTLE)
  @RateLimitTrackers(['ip', 'email'])
  emailBuckets() {}

  @Throttle(TEST_THROTTLE)
  @RateLimitTrackers(['ip', 'phone'])
  phoneBuckets() {}

  @Throttle(TEST_THROTTLE)
  @RateLimitTrackers(['email'])
  emailOnly() {}

  @SkipThrottle({ medium: true, long: true })
  skipped() {}

  plain() {}
}

type Handler = (...args: any[]) => unknown;

const handlerOf = (controller: Type<unknown>, method: string): Handler =>
  (controller.prototype as Record<string, unknown>)[method] as Handler;

describe('RateLimitGuard', () => {
  const ip = '203.0.113.5';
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
      new Reflector(),
    );

  const createContext = (
    handler: Handler,
    request: Record<string, any> = {},
  ) => {
    const req = {
      ip,
      body: {},
      headers: {},
      ...request,
    };
    const res = {
      header: vi.fn(),
      getHeader: vi.fn(),
    };
    const context = {
      getHandler: () => handler,
      getClass: () => TestController,
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext;
    return { context, req, res };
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

  it('returns the userId when authenticated and falls back to IP otherwise', async () => {
    const authenticated = createContext(handlerOf(TestController, 'plain'), {
      user: { id: 'user-1' },
    });
    await guard.canActivate(authenticated.context);

    expect(increment).toHaveBeenCalledWith(
      'medium:user-1',
      RATE_LIMIT_MEDIUM_TTL,
      RATE_LIMIT_MEDIUM_LIMIT,
      RATE_LIMIT_MEDIUM_TTL,
      'medium',
    );

    increment.mockClear();
    const anonymous = createContext(handlerOf(TestController, 'plain'));
    await guard.canActivate(anonymous.context);

    expect(increment).toHaveBeenCalledWith(
      `medium:${ip}`,
      RATE_LIMIT_MEDIUM_TTL,
      RATE_LIMIT_MEDIUM_LIMIT,
      RATE_LIMIT_MEDIUM_TTL,
      'medium',
    );
  });

  it('applies global defaults when a handler has no @Throttle override', async () => {
    const { context } = createContext(handlerOf(TestController, 'plain'));

    await guard.canActivate(context);

    expect(increment).toHaveBeenCalledTimes(2);
    expect(increment).toHaveBeenNthCalledWith(
      1,
      `medium:${ip}`,
      RATE_LIMIT_MEDIUM_TTL,
      RATE_LIMIT_MEDIUM_LIMIT,
      RATE_LIMIT_MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      `long:${ip}`,
      RATE_LIMIT_LONG_TTL,
      RATE_LIMIT_LONG_LIMIT,
      RATE_LIMIT_LONG_TTL,
      'long',
    );
  });

  it('respects route-level @Throttle ttl and limit overrides', async () => {
    const { context } = createContext(
      handlerOf(TestController, 'overrideOnly'),
    );

    await guard.canActivate(context);

    expect(increment).toHaveBeenCalledTimes(2);
    expect(increment).toHaveBeenNthCalledWith(
      1,
      `medium:${ip}`,
      MEDIUM_TTL,
      MEDIUM_LIMIT,
      MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      `long:${ip}`,
      LONG_TTL,
      LONG_LIMIT,
      LONG_TTL,
      'long',
    );
  });

  it('enforces independent IP and hashed-email buckets', async () => {
    const { context } = createContext(
      handlerOf(TestController, 'emailBuckets'),
      { body: { email: '  Jane@Example.com ' } },
    );

    await guard.canActivate(context);

    const emailTracker = hashRateLimitValue('jane@example.com');
    expect(increment).toHaveBeenCalledTimes(4);
    expect(increment).toHaveBeenNthCalledWith(
      1,
      `medium:${ip}`,
      MEDIUM_TTL,
      MEDIUM_LIMIT,
      MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      `medium:${emailTracker}`,
      MEDIUM_TTL,
      MEDIUM_LIMIT,
      MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      3,
      `long:${ip}`,
      LONG_TTL,
      LONG_LIMIT,
      LONG_TTL,
      'long',
    );
    expect(increment).toHaveBeenNthCalledWith(
      4,
      `long:${emailTracker}`,
      LONG_TTL,
      LONG_LIMIT,
      LONG_TTL,
      'long',
    );
    for (const [key] of increment.mock.calls) {
      expect(key).not.toContain('jane@example.com');
      expect(key).not.toContain(`${ip}:`);
    }
  });

  it('enforces independent IP and hashed-phone buckets', async () => {
    const { context } = createContext(
      handlerOf(TestController, 'phoneBuckets'),
      { body: { phone: '0801 234 5678', name: 'Jane Doe' } },
    );

    await guard.canActivate(context);

    const phoneTracker = hashRateLimitValue('08012345678');
    expect(increment).toHaveBeenCalledTimes(4);
    expect(increment).toHaveBeenNthCalledWith(
      1,
      `medium:${ip}`,
      MEDIUM_TTL,
      MEDIUM_LIMIT,
      MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      `medium:${phoneTracker}`,
      MEDIUM_TTL,
      MEDIUM_LIMIT,
      MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      3,
      `long:${ip}`,
      LONG_TTL,
      LONG_LIMIT,
      LONG_TTL,
      'long',
    );
    expect(increment).toHaveBeenNthCalledWith(
      4,
      `long:${phoneTracker}`,
      LONG_TTL,
      LONG_LIMIT,
      LONG_TTL,
      'long',
    );
    for (const [key] of increment.mock.calls) {
      expect(key).not.toContain('0801');
      expect(key).not.toContain('Jane Doe');
      expect(key).not.toContain(`${ip}:`);
    }
  });

  it('normalizes phone formatting into the same tracker key', async () => {
    const first = createContext(handlerOf(TestController, 'phoneBuckets'), {
      body: { phone: '0801-234-5678' },
    });
    await guard.canActivate(first.context);
    const firstKeys = increment.mock.calls.map(([key]) => key);

    increment.mockClear();
    const second = createContext(handlerOf(TestController, 'phoneBuckets'), {
      body: { phone: '0801 234 5678' },
    });
    await guard.canActivate(second.context);
    const secondKeys = increment.mock.calls.map(([key]) => key);

    expect(secondKeys).toEqual(firstKeys);
  });

  it('tracks an email-only handler without including IP', async () => {
    const { context } = createContext(handlerOf(TestController, 'emailOnly'), {
      body: { email: 'User@Example.com' },
    });

    await guard.canActivate(context);

    const emailTracker = hashRateLimitValue('user@example.com');
    expect(increment).toHaveBeenCalledTimes(2);
    expect(increment).toHaveBeenNthCalledWith(
      1,
      `medium:${emailTracker}`,
      MEDIUM_TTL,
      MEDIUM_LIMIT,
      MEDIUM_TTL,
      'medium',
    );
    expect(increment).toHaveBeenNthCalledWith(
      2,
      `long:${emailTracker}`,
      LONG_TTL,
      LONG_LIMIT,
      LONG_TTL,
      'long',
    );
    for (const [key] of increment.mock.calls) {
      expect(key).not.toContain(ip);
      expect(key).not.toContain('user@example.com');
    }
  });

  it('skips handlers marked with @SkipThrottle', async () => {
    const { context } = createContext(handlerOf(TestController, 'skipped'));

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(increment).not.toHaveBeenCalled();
  });

  it('returns a 429 with a standard Retry-After header when blocked', async () => {
    increment.mockResolvedValue({
      totalHits: 4,
      timeToExpire: 10,
      isBlocked: true,
      timeToBlockExpire: 42,
    });
    const { context, res } = createContext(handlerOf(TestController, 'plain'));

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ThrottlerException,
    );
    expect(res.header).toHaveBeenCalledWith('Retry-After', 42);

    try {
      await guard.canActivate(context);
    } catch (error) {
      expect((error as ThrottlerException).getStatus()).toBe(429);
    }
  });

  it('preserves an existing Retry-After header when already set', async () => {
    increment.mockResolvedValue({
      totalHits: 4,
      timeToExpire: 10,
      isBlocked: true,
      timeToBlockExpire: 42,
    });
    const { context, res } = createContext(handlerOf(TestController, 'plain'));
    res.getHeader.mockReturnValue('17');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ThrottlerException,
    );

    expect(res.header).not.toHaveBeenCalledWith('Retry-After', expect.anything());
  });
});
