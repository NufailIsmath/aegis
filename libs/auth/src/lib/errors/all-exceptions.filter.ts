import {
  ArgumentsHost,
  BadGatewayException,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';

/** Duck-typed shape of viem's error classes (HttpRequestError, RpcRequestError,
 * InvalidAddressError, etc.) - viem isn't a dependency of every service that
 * needs to classify these, so we detect the shape rather than importing it. */
function viemShortMessage(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && typeof (err as any).shortMessage === 'string'
    ? (err as any).shortMessage
    : undefined;
}

/** An internal service-to-service HTTP call (e.g. pathfinder -> chain-data
 * via @nestjs/axios) already got a classified {statusCode, message} body back
 * from the callee's own AllExceptionsFilter - axios throws on non-2xx by
 * default, so that response arrives here as `err.response.data` rather than
 * a value we can just return. Forward it as-is instead of re-flattening it
 * into a generic 500. */
function axiosUpstreamResponse(
  err: unknown,
): { status: number; body: unknown } | undefined {
  const response = typeof err === 'object' && err !== null ? (err as any).response : undefined;
  if (response && typeof response.status === 'number') {
    return { status: response.status, body: response.data };
  }
  return undefined;
}

/**
 * Catch-all so that an exception thrown outside a controller's own
 * try/catch (an unsupported chainId, a rate-limited/unreachable upstream RPC,
 * a malformed address rejected by viem, ...) still (a) logs the full error
 * server-side - this IS "where do I see the logs", since nothing here writes
 * to a file, just the service's own stdout/stderr via Nest's Logger - and
 * (b) returns a clean, categorized status instead of an opaque 500.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('UnhandledException');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    if (exception instanceof HttpException) {
      this.logger.error(
        `${request?.method} ${request?.url} -> ${exception.getStatus()} ${exception.message}`,
      );
      response.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    const err = exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(`${request?.method} ${request?.url} -> unhandled: ${err.message}`, err.stack);

    if (err.name === 'ChainNotSupportedError') {
      response.status(400).json(new BadRequestException(err.message).getResponse());
      return;
    }

    const upstream = axiosUpstreamResponse(err);
    if (upstream) {
      response.status(upstream.status).json(upstream.body);
      return;
    }

    const shortMessage = viemShortMessage(err);
    if (shortMessage) {
      response
        .status(502)
        .json(
          new BadGatewayException(`Upstream chain RPC error: ${shortMessage}`).getResponse(),
        );
      return;
    }

    response.status(500).json({ statusCode: 500, message: 'Internal server error' });
  }
}
