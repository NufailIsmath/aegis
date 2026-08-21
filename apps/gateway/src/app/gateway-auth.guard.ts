import { ExecutionContext, Injectable } from '@nestjs/common';
import { JwtAuthGuard } from '@org/auth';

const PUBLIC_PATH_PREFIXES = ['/api/auth/login', '/api/auth/bootstrap', '/api/health'];

/**
 * The gateway is a single wildcard proxy route (see proxy.controller.ts), so
 * there's no per-handler @Public() to decorate - this checks path prefixes
 * instead, then falls through to the normal JwtAuthGuard/passport check.
 * This is the "gateway enforces auth at the edge" piece from plan §5;
 * fine-grained roles/permissions are still enforced by the owning service.
 */
@Injectable()
export class GatewayAuthGuard extends JwtAuthGuard {
  override canActivate(context: ExecutionContext): ReturnType<JwtAuthGuard['canActivate']> {
    const request = context.switchToHttp().getRequest();
    if (PUBLIC_PATH_PREFIXES.some((prefix) => request.path.startsWith(prefix))) {
      return true;
    }
    return super.canActivate(context);
  }
}
