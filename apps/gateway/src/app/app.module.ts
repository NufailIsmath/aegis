import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { AuthModule } from '@org/auth';
import { DocumentsProxyController } from './documents-proxy.controller.js';
import { GatewayAuthGuard } from './gateway-auth.guard.js';
import { ProxyController } from './proxy.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HttpModule,
    AuthModule.forRoot({
      jwtSecret: process.env['JWT_SECRET'] ?? 'dev-only-change-me',
      jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '1h',
    }),
  ],
  controllers: [DocumentsProxyController, ProxyController],
  providers: [{ provide: APP_GUARD, useClass: GatewayAuthGuard }],
})
export class AppModule {}
