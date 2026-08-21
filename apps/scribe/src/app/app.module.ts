import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { AuthModule, JwtAuthGuard, PermissionGuard, RolesGuard } from '@org/auth';
import { AppController } from './app.controller.js';
import { DossierModule } from './dossier/dossier.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HttpModule,
    AuthModule.forRoot({
      jwtSecret: process.env['JWT_SECRET'] ?? 'dev-only-change-me',
      jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '1h',
    }),
    DossierModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}
