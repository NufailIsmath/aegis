import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const port = process.env['WATCHTOWER_PORT'] || 3005;
  await app.listen(port);
  Logger.log(`Aegis watchtower service running on: http://localhost:${port}/api`);
}

bootstrap();
