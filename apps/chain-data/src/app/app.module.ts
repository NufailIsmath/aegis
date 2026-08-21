import { Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ServiceTokenGuard } from '@org/auth';
import { EventBusModule } from '@org/event-contracts';
import { AppController } from './app.controller.js';
import { ChainDataController } from './chain-data.controller.js';
import { chainAdapterRegistryProvider } from './chain-registry.provider.js';

const SERVICE_JWT_SECRET = process.env['SERVICE_JWT_SECRET'] ?? 'dev-only-service-secret-change-me';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.register({}),
    EventBusModule.forRootAsync(process.env['NATS_URL'] ?? 'nats://localhost:4222'),
  ],
  controllers: [AppController, ChainDataController],
  providers: [
    chainAdapterRegistryProvider,
    {
      provide: APP_GUARD,
      useFactory: (jwtService: JwtService, reflector: Reflector) =>
        new ServiceTokenGuard(jwtService, SERVICE_JWT_SECRET, reflector),
      inject: [JwtService, Reflector],
    },
  ],
})
export class AppModule {}
