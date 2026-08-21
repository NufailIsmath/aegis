import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/require-permission.decorator.js';
import { AuthenticatedUser } from '../types.js';

/** Layer 3: does this identity hold the fine-grained permission for this action? */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredPermissions || requiredPermissions.length === 0) return true;

    const user: AuthenticatedUser = context.switchToHttp().getRequest().user;
    return requiredPermissions.every((permission) => user?.permissions?.includes(permission));
  }
}
