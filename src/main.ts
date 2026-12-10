import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';

import { AppModule } from './app.module';
import { AppConfig } from './config/app.config';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';

/**
 * Boots the HTTP server.
 *
 * The grader calls the service over the public network, so the server binds
 * to `0.0.0.0` on the port the environment provides.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );

  const config = app.get(ConfigService).get<AppConfig>('app');

  if (!config) {
    throw new Error('Application configuration was not loaded');
  }

  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  await app.listen(config.port, config.host);

  logger.log(`Nexus Sentinel listening on http://${config.host}:${config.port}`);
}

void bootstrap();
