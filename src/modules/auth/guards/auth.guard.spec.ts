import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../../../../generated/prisma/enums.js';
import { AuthGuard } from './auth.guard.js';

describe('AuthGuard', () => {
  const reflector = new Reflector();
  const getAllAndOverride = vi.spyOn(reflector, 'getAllAndOverride');
  const jwtService = { verifyAsync: vi.fn() };
  const guard = new AuthGuard(jwtService as unknown as JwtService, reflector);

  const payload = {
    id: 'user-1',
    role: UserRole.MANAGER,
    orgId: 'org-1',
    serviceId: null,
  };

  const createContext = (authorization?: string) => {
    const request = { headers: { authorization } };
    const context = {
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    return { context, request };
  };

  beforeEach(() => {
    getAllAndOverride.mockReset();
    jwtService.verifyAsync.mockReset();
  });

  it('bypasses authentication for public handlers and classes, ignoring invalid tokens', async () => {
    getAllAndOverride.mockReturnValue(true);
    const { context } = createContext('Bearer definitely-not-a-jwt');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(getAllAndOverride).toHaveBeenCalledWith(expect.any(String), [
      context.getHandler(),
      context.getClass(),
    ]);
  });

  it('gives handler-level public metadata precedence over class metadata', async () => {
    getAllAndOverride.mockReturnValue(true);
    const { context } = createContext();

    await guard.canActivate(context);

    expect(getAllAndOverride).toHaveBeenCalledWith(expect.any(String), [
      context.getHandler(),
      context.getClass(),
    ]);
  });

  it('rejects requests with lowercase bearer or without a Bearer scheme', async () => {
    getAllAndOverride.mockReturnValue(false);

    for (const authorization of [
      undefined,
      'Basic abc',
      'bearer token',
      'Token abc',
    ]) {
      const { context } = createContext(authorization);

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects Bearer headers with a missing or empty token', async () => {
    getAllAndOverride.mockReturnValue(false);

    for (const authorization of ['Bearer', 'Bearer ']) {
      const { context } = createContext(authorization);

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('attaches the exact payload for a valid token', async () => {
    getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockResolvedValue(payload);
    const { context, request } = createContext('Bearer valid-token');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('valid-token');
    expect(request).toMatchObject({ user: payload });
  });

  it.each([
    ['invalid signature'],
    ['jwt expired'],
    ['jwt malformed'],
    ['"alg" is not supported'],
  ])('returns 401 when JWT verification fails with "%s"', async (message) => {
    getAllAndOverride.mockReturnValue(false);
    jwtService.verifyAsync.mockRejectedValueOnce(new Error(message));
    const { context } = createContext('Bearer broken-token');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
