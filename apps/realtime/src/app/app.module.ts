import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { JwtModule } from '@nestjs/jwt';
import { EventBusModule } from '@org/event-contracts';
import { AppController } from './app.controller.js';
import { RealtimeCaseMgmtClient } from './realtime-case-mgmt-client.service.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HttpModule,
    JwtModule.register({}),
    EventBusModule.forRootAsync(process.env['NATS_URL'] ?? 'nats://localhost:4222'),
  ],
  controllers: [AppController],
  providers: [RealtimeGateway, RealtimeCaseMgmtClient],
})
export class AppModule {}
