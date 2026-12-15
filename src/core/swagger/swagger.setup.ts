import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

export const SWAGGER_PATH = 'api-docs';
export const SWAGGER_JSON_PATH = 'api-docs-json';

export function buildSwaggerDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('QueueEase API')
    .setDescription(
      [
        'QueueEase is a multi-tenant virtual queue management platform designed to eliminate the inconvenience of long physical queues in service-oriented organizations. The platform enables organizations to digitize and streamline their queue management processes, allowing customers to join queues remotely through a web link or WhatsApp instead of physically waiting in line.',
        '',
        'Use the **Authorize** button with a bearer access token returned by the login or',
        'refresh endpoint to call protected routes.',
      ].join('\n'),
    )
    .setVersion('2.0.0')
    .addServer('/', 'Current server')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Access token returned by POST /api/auth/login, /api/auth/signup, or /api/auth/refresh.',
      },
      'bearerAuth',
    )
    .addTag('Health', 'Service availability checks.')
    .addTag(
      'Auth',
      'Signup, login, refresh-token rotation, logout, email verification, and password recovery.',
    )
    .addTag('Organization', 'Current organization profile management.')
    .addTag('Services', 'Service catalog and queue configuration.')
    .addTag('Users', 'Organization users, profiles, and role management.')
    .addTag(
      'Tickets',
      'Public ticket creation, staff queue operations, and organization service lookup.',
    )
    .addTag('Queue', 'Live queue status and daily queue analytics.')
    .addTag('Predictions', 'Queue wait-time prediction integration.')
    .addTag('WhatsApp', 'Meta WhatsApp Cloud API webhook endpoints.')
    .build();

  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): void {
  const document = buildSwaggerDocument(app);

  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    customSiteTitle: 'QueueEase API Docs',
    jsonDocumentUrl: SWAGGER_JSON_PATH,
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
      displayRequestDuration: true,
    },
  });
}
