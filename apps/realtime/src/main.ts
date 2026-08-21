import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: '*' });

  const port = process.env['REALTIME_PORT'] || 3007;
  await app.listen(port);
  Logger.log(`Aegis realtime service running on: http://localhost:${port}`);
}

bootstrap();
