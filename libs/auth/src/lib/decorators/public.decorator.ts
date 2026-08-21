import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Marks an endpoint as exempt from JwtAuthGuard (login, health checks). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
