import { createHash } from 'node:crypto';
import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';
import {
  RATE_LIMIT_TRACKER_KEY,
  type RateLimitTrackerKind,
} from './rate-limit.policies.js';

interface RateLimitUser {
  id?: string;
}

type RateLimitRequest = Omit<Request, 'body'> & {
  user?: RateLimitUser;
  body?: Record<string, unknown>;
};

export function hashRateLimitValue(value: unknown): string {
  const normalized =
    typeof value === 'string' ? value.trim().toLowerCase() : '';
  return createHash('sha256').update(normalized).digest('hex');
}

function normalizePhone(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.replace(/\D/g, '') || trimmed.toLowerCase();
}

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
  ) {
    super(options, storageService, reflector);
  }

  protected async getTracker(
    req: Record<string, any>,
    context?: ExecutionContext,
  ): Promise<string> {
    const request = req as RateLimitRequest;
    const primary = this.getTrackers(context)?.[0];

    if (!primary) {
      return request.user?.id ?? this.getIp(request);
    }

    return this.resolveTracker(request, primary);
  }

  protected async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    const passed = await super.handleRequest(requestProps);
    if (!passed) return false;

    const secondaryTrackers =
      this.getTrackers(requestProps.context)?.slice(1) ?? [];
    if (secondaryTrackers.length === 0) return true;

    const { req } = this.getRequestResponse(requestProps.context);
    const request = req as RateLimitRequest;

    for (const kind of secondaryTrackers) {
      const tracker = this.resolveTracker(request, kind);
      const secondaryPassed = await super.handleRequest({
        ...requestProps,
        getTracker: () => tracker,
      });
      if (!secondaryPassed) return false;
    }

    return true;
  }

  protected async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const { res } = this.getRequestResponse(context);
    const existing =
      typeof res.getHeader === 'function'
        ? res.getHeader('Retry-After')
        : undefined;

    if (existing === undefined) {
      this.setResponseHeader(
        res,
        'Retry-After',
        Math.max(1, throttlerLimitDetail.timeToBlockExpire),
      );
    }

    await super.throwThrottlingException(context, throttlerLimitDetail);
  }

  private getTrackers(
    context?: ExecutionContext,
  ): readonly RateLimitTrackerKind[] | undefined {
    return context
      ? this.reflector.getAllAndOverride<readonly RateLimitTrackerKind[]>(
          RATE_LIMIT_TRACKER_KEY,
          [context.getHandler(), context.getClass()],
        )
      : undefined;
  }

  private resolveTracker(
    request: RateLimitRequest,
    kind: RateLimitTrackerKind,
  ): string {
    switch (kind) {
      case 'ip':
        return this.getIp(request);
      case 'email':
        return hashRateLimitValue(this.readBody(request).email);
      case 'phone':
        return hashRateLimitValue(
          normalizePhone(this.readBody(request).phone),
        );
    }
  }

  private getIp(request: RateLimitRequest): string {
    return request.ip || 'unknown-ip';
  }

  private readBody(request: RateLimitRequest): Record<string, unknown> {
    return request.body ?? {};
  }
}
