import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AuditExceptionFilter,
  AuditInterceptor,
  AuditModule,
  AuditService,
  AuthModule,
  JwtAuthGuard,
  PermissionGuard,
  RolesGuard,
} from '@org/auth';
import { AppController } from './app.controller.js';
import { AgencyEntity } from './entities/agency.entity.js';
import { RoleEntity } from './entities/role.entity.js';
import { UserEntity } from './entities/user.entity.js';
import { IamAuthModule } from './auth/iam-auth.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('POSTGRES_HOST', 'localhost'),
        port: config.get<number>('POSTGRES_PORT', 5433),
        username: config.get('POSTGRES_USER', 'aegis'),
        password: config.get('POSTGRES_PASSWORD', 'aegis_dev_password'),
        database: config.get('POSTGRES_DB', 'aegis'),
        entities: [UserEntity, AgencyEntity, RoleEntity],
        autoLoadEntities: true,
        synchronize: true, // dev-only; production uses migrations
      }),
    }),
    AuthModule.forRoot({
      jwtSecret: process.env['JWT_SECRET'] ?? 'dev-only-change-me',
      jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '1h',
    }),
    AuditModule,
    IamAuthModule,
    UsersModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    {
      provide: APP_INTERCEPTOR,
      useFactory: (auditService: AuditService) => new AuditInterceptor(auditService),
      inject: [AuditService],
    },
    {
      provide: APP_FILTER,
      useFactory: (auditService: AuditService) => new AuditExceptionFilter(auditService),
      inject: [AuditService],
    },
  ],
})
export class AppModule {}
