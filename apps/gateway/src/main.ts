import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: true, credentials: true });

  const port = process.env['GATEWAY_PORT'] || 3000;
  await app.listen(port);
  Logger.log(`Aegis gateway running on: http://localhost:${port}/api`);
}

bootstrap();
