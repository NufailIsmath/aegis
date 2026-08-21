import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { AuditService } from './audit.service.js';

/**
 * Guards run before interceptors in Nest's request lifecycle, so a request
 * rejected by JwtAuthGuard/RolesGuard/PermissionGuard never reaches
 * AuditInterceptor. This filter is what actually satisfies plan §7's "every
 * lookup is sealed and audited" for denied requests, not just successful ones.
 */
@Catch(HttpException)
export class AuditExceptionFilter implements ExceptionFilter {
  constructor(private readonly auditService: AuditService) {}

  catch(exception: HttpException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const status = exception.getStatus();

    this.auditService
      .record({
        userId: request.user?.userId,
        action: `${request.method} ${request.url}`,
        metadata: { status, denied: true, message: exception.message },
      })
      .catch(() => {
        // Never let an audit write failure mask the original error response.
      });

    response.status(status).json(
      status === HttpStatus.INTERNAL_SERVER_ERROR
        ? { statusCode: status, message: 'Internal server error' }
        : exception.getResponse(),
    );
  }
}
