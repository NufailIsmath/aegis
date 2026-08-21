import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const BearerToken = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const request = ctx.switchToHttp().getRequest();
  const header: string | undefined = request.headers['authorization'];
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
});
