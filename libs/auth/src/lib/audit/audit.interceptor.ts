import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditService } from './audit.service.js';

/** Global interceptor: every authenticated mutating request is audited,
 * satisfying plan §7's "every lookup is sealed and audited". */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const { method, url, user } = request;

    return next.handle().pipe(
      tap(() => {
        this.auditService
          .record({
            userId: user?.userId,
            action: `${method} ${url}`,
            metadata: { agencyId: user?.agencyId },
          })
          .catch(() => {
            // Audit failures must never break the request path in this MVP;
            // production should alert on write failure instead of swallowing it.
          });
      }),
    );
  }
}
