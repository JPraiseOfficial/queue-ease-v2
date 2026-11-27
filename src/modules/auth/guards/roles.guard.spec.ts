import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../../../generated/prisma/enums.js';
import { RolesGuard } from './roles.guard.js';

describe('RolesGuard', () => {
  const reflector = new Reflector();
  const getAllAndOverride = vi.spyOn(reflector, 'getAllAndOverride');
  const guard = new RolesGuard(reflector);

  const createContext = (role?: UserRole) =>
    ({
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user: role ? { role } : undefined }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    getAllAndOverride.mockReset();
  });

  it('allows a user whose role matches the required roles', () => {
    getAllAndOverride.mockReturnValue([UserRole.MANAGER, UserRole.ADMIN]);

    expect(guard.canActivate(createContext(UserRole.ADMIN))).toBe(true);
  });

  it('denies a user whose role does not match the required roles', () => {
    getAllAndOverride.mockReturnValue([UserRole.MANAGER]);

    expect(guard.canActivate(createContext(UserRole.STAFF))).toBe(false);
  });

  it('allows a route without role metadata', () => {
    getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(createContext())).toBe(true);
  });
});
