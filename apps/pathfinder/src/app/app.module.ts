import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule, JwtAuthGuard, PermissionGuard, RolesGuard } from '@org/auth';
import { EventBusModule } from '@org/event-contracts';
import { GraphStoreModule } from '@org/graph-store';
import { AppController } from './app.controller.js';
import { ChainDataClient } from './chain-data-client.service.js';
import { TraceController } from './trace.controller.js';
import { TraceService } from './trace.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HttpModule,
    JwtModule.register({}),
    AuthModule.forRoot({
      jwtSecret: process.env['JWT_SECRET'] ?? 'dev-only-change-me',
      jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '1h',
    }),
    EventBusModule.forRootAsync(process.env['NATS_URL'] ?? 'nats://localhost:4222'),
    GraphStoreModule.forRoot({
      host: process.env['POSTGRES_HOST'] ?? 'localhost',
      port: Number(process.env['POSTGRES_PORT'] ?? 5433),
      user: process.env['POSTGRES_USER'] ?? 'aegis',
      password: process.env['POSTGRES_PASSWORD'] ?? 'aegis_dev_password',
      database: process.env['POSTGRES_DB'] ?? 'aegis',
    }),
  ],
  controllers: [AppController, TraceController],
  providers: [
    ChainDataClient,
    TraceService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}
