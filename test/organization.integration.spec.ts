import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { User } from '../generated/prisma/client.js';
import { configureApp } from '../src/bootstrap.js';
import { GlobalProvidersModule } from '../src/core/global-providers.module.js';
import { InfraModule } from '../src/core/infrastructure/infra.module.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import { AuthModule } from '../src/modules/auth/auth.module.js';
import { OrganizationModule } from '../src/modules/organization/organization.module.js';
import {
  cleanupTicketQueueTestData,
  createTicketQueueFixture,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@org-integration.queueease.local';
const ORG_NAME_PREFIX = 'Org Integration Org ';

describe('Organization integration', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        InfraModule,
        AuthModule,
        OrganizationModule,
        GlobalProvidersModule,
      ],
    }).compile();

    const nestApp = moduleRef.createNestApplication();
    configureApp(nestApp);
    app = nestApp as INestApplication<App>;
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    server = app.getHttpServer() as App;
  });

  afterEach(async () => {
    await cleanupTicketQueueTestData(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  function buildFixture(): Promise<TicketQueueFixture> {
    return createTicketQueueFixture(prisma, {
      namePrefix: ORG_NAME_PREFIX,
      emailDomain: TEST_DOMAIN,
    });
  }

  function accessToken(user: User): Promise<string> {
    return jwtService.signAsync({
      id: user.id,
      role: user.role,
      orgId: user.orgId,
      serviceId: user.serviceId,
    });
  }

  it('returns the persisted organization for an authenticated manager', async () => {
    const fixture = await buildFixture();

    const response = await request(server)
      .get('/api/org')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .expect(200);

    expect(response.body.data).toMatchObject({
      id: fixture.organization.id,
      name: fixture.organization.name,
      orgCode: fixture.organization.orgCode,
      location: fixture.organization.location,
    });
  });

  it('updates allowed fields and persists the change', async () => {
    const fixture = await buildFixture();
    const name = `${ORG_NAME_PREFIX}Updated ${fixture.organization.id}`;

    await request(server)
      .patch('/api/org/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({ name, location: 'Abuja', availability: 'always_open' })
      .expect(200);

    await expect(
      prisma.organization.findUnique({
        where: { id: fixture.organization.id },
      }),
    ).resolves.toMatchObject({
      name,
      location: 'Abuja',
      availability: 'always_open',
    });
  });

  it('rejects an invalid organization time through the DTO/pipe', async () => {
    const fixture = await buildFixture();

    await request(server)
      .patch('/api/org/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({ openingTime: '9:00', closingTime: '25:00' })
      .expect(400);

    await expect(
      prisma.organization.findUnique({
        where: { id: fixture.organization.id },
      }),
    ).resolves.toMatchObject({
      openingTime: fixture.organization.openingTime,
      closingTime: fixture.organization.closingTime,
    });
  });

  it('connects the organization DTO with one representative invalid value', async () => {
    const fixture = await buildFixture();

    await request(server)
      .patch('/api/org/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({ availability: 'sometimes' })
      .expect(400);
  });

  it('strips mass-assignment fields on update', async () => {
    const fixture = await buildFixture();
    const original = await prisma.organization.findUnique({
      where: { id: fixture.organization.id },
    });

    await request(server)
      .patch('/api/org/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({
        location: 'Abuja',
        id: 'attacker-controlled',
        createdAt: '2000-01-01T00:00:00.000Z',
      })
      .expect(200);

    await expect(
      prisma.organization.findUnique({
        where: { id: fixture.organization.id },
      }),
    ).resolves.toMatchObject({
      id: fixture.organization.id,
      createdAt: original?.createdAt,
      location: 'Abuja',
    });
  });

  it('rejects unauthenticated organization requests', async () => {
    await request(server).get('/api/org').expect(401);
    await request(server).patch('/api/org/edit').send({}).expect(401);
  });

  it('denies non-manager mutations while allowing staff to read their organization', async () => {
    const fixture = await buildFixture();

    await request(server)
      .patch('/api/org/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
      .send({ location: 'Abuja' })
      .expect(403);

    await request(server)
      .patch('/api/org/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.admin)}`)
      .send({ location: 'Abuja' })
      .expect(403);

    await request(server)
      .get('/api/org')
      .set('Authorization', `Bearer ${await accessToken(fixture.staff)}`)
      .expect(200);
  });
});
