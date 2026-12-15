import {
  RequestMethod,
  ValidationPipe,
  type INestApplication,
  type Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { EnvConfig } from './core/config/configuration.js';
import { setupSwagger } from './core/swagger/swagger.setup.js';

export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('api', {
    exclude: [{ path: '/', method: RequestMethod.GET }],
  });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  return app;
}

export async function bootstrap(
  module: Type<unknown> = AppModule,
): Promise<void> {
  const app = await NestFactory.create(module, { rawBody: true });
  configureApp(app);

  const config = app.get(ConfigService<EnvConfig, true>);
  const environment = config.get('app.env', { infer: true });
  const isProduction = environment === 'production';

  app.enableCors({
    origin: isProduction
      ? config.get('app.frontendUrl', { infer: true })
      : true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Swagger is a developer-facing tool, so it is deliberately skipped in tests.
  // Integration and e2e tests use configureApp() directly, which never mounts it.
  if (environment !== 'test') {
    setupSwagger(app);
  }

  await app.listen(config.get('app.port', { infer: true }));
}
