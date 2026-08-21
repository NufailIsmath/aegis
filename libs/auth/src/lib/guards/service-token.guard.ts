import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

export const SERVICE_TOKEN_HEADER = 'x-service-token';

/**
 * Dev-mode stand-in for the plan's "sealed lookups" requirement (§7): every
 * inter-service call is signed. Production hardening (Phase 6) swaps this for
 * mTLS + SPIFFE/SPIRE service identity; until then, a shared-secret JWT proves
 * the caller is a known service rather than an arbitrary network client.
 */
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly serviceSecret: string,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const token = request.headers[SERVICE_TOKEN_HEADER];
    if (!token) throw new UnauthorizedException('Missing service token');

    try {
      const payload = this.jwtService.verify(token, { secret: this.serviceSecret });
      request.callingService = payload.service;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid service token');
    }
  }
}

export function issueServiceToken(
  jwtService: JwtService,
  serviceSecret: string,
  serviceName: string,
): string {
  return jwtService.sign({ service: serviceName }, { secret: serviceSecret, expiresIn: '5m' });
}
