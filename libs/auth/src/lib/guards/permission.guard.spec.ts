import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionGuard } from './permission.guard.js';

function contextWithUser(permissions: string[]) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: { permissions } }) }),
  } as unknown as ExecutionContext;
}

describe('PermissionGuard', () => {
  it('allows access when no permissions are required', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);
    expect(guard.canActivate(contextWithUser([]))).toBe(true);
  });

  it('requires every listed permission to be present', () => {
    const reflector = {
      getAllAndOverride: () => ['case:write', 'label:edit'],
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);
    expect(guard.canActivate(contextWithUser(['case:write']))).toBe(false);
    expect(guard.canActivate(contextWithUser(['case:write', 'label:edit']))).toBe(true);
  });
});
