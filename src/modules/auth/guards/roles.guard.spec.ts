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

  it('allows a route without role metadata, even without a user', () => {
    getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(createContext())).toBe(true);
  });

  it('allows every matching role', () => {
    for (const role of [UserRole.MANAGER, UserRole.ADMIN, UserRole.STAFF]) {
      getAllAndOverride.mockReturnValueOnce([role]);

      expect(guard.canActivate(createContext(role))).toBe(true);
    }
  });

  it('denies a role that is not in the required roles', () => {
    getAllAndOverride.mockReturnValue([UserRole.MANAGER]);

    expect(guard.canActivate(createContext(UserRole.ADMIN))).toBe(false);
    expect(guard.canActivate(createContext(UserRole.STAFF))).toBe(false);
  });

  it('denies a missing user on a role-protected route', () => {
    getAllAndOverride.mockReturnValue([UserRole.MANAGER]);

    expect(guard.canActivate(createContext())).toBe(false);
  });

  it('denies when the required roles array is empty', () => {
    getAllAndOverride.mockReturnValue([]);

    expect(guard.canActivate(createContext(UserRole.MANAGER))).toBe(false);
  });

  it('uses handler metadata with precedence over class metadata', () => {
    getAllAndOverride.mockReturnValue([UserRole.MANAGER]);
    const context = createContext(UserRole.MANAGER);

    expect(guard.canActivate(context)).toBe(true);
    expect(getAllAndOverride).toHaveBeenCalledWith(expect.any(String), [
      context.getHandler(),
      context.getClass(),
    ]);
  });

  it.each([
    [[UserRole.MANAGER], UserRole.MANAGER, true],
    [[UserRole.MANAGER], UserRole.ADMIN, false],
    [[UserRole.MANAGER], UserRole.STAFF, false],
    [[UserRole.MANAGER, UserRole.ADMIN], UserRole.ADMIN, true],
    [[UserRole.MANAGER, UserRole.ADMIN], UserRole.STAFF, false],
    [[UserRole.MANAGER, UserRole.ADMIN, UserRole.STAFF], UserRole.STAFF, true],
  ])(
    'allows %s when required roles are %j (expected: %s)',
    (required, actual, expected) => {
      getAllAndOverride.mockReturnValueOnce(required);
      expect(guard.canActivate(createContext(actual))).toBe(expected);
    },
  );
});
