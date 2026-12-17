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
import { ServiceModule } from '../src/modules/services/service.module.js';
import {
  cleanupTicketQueueTestData,
  createTicketQueueFixture,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@service-integration.queueease.local';
const ORG_NAME_PREFIX = 'Service Integration Org ';
let sequence = 0;

function uniqueSuffix() {
  sequence += 1;
  return `${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildServicePayload(
  fixture: TicketQueueFixture,
  overrides: Record<string, unknown> = {},
) {
  const suffix = uniqueSuffix();
  return {
    name: `Integration Service ${suffix}`,
    description: 'Integration service description',
    code: `SRV-${suffix}`,
    department: 'General',
    queuePrefix: `S${String(sequence % 100).padStart(2, '0')}`,
    avgTime: 5,
    dailyCapacity: '50',
    maxQueueSize: '100',
    openingTime: '09:00',
    closingTime: '17:00',
    openingDays: ['Monday', 'Tuesday', 'Wednesday'],
    orgId: fixture.organization.id,
    ...overrides,
  };
}

describe('Service integration', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [InfraModule, AuthModule, ServiceModule, GlobalProvidersModule],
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

  async function createService(
    fixture: TicketQueueFixture,
    overrides: Record<string, unknown> = {},
  ) {
    const response = await request(server)
      .post('/api/service')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send(buildServicePayload(fixture, overrides))
      .expect(201);

    return response.body.data as Record<string, any>;
  }

  it('creates a service with the supplied configuration under the caller organization', async () => {
    const fixture = await buildFixture();
    const payload = buildServicePayload(fixture, {
      name: `Created ${uniqueSuffix()}`,
      code: `CREATE-${uniqueSuffix()}`,
      queuePrefix: 'CRT',
    });
    const response = await request(server)
      .post('/api/service')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send(payload)
      .expect(201);

    expect(response.body.data).toMatchObject({
      name: payload.name,
      description: payload.description,
      code: payload.code,
      queuePrefix: payload.queuePrefix,
      openingTime: payload.openingTime,
      closingTime: payload.closingTime,
      openingDays: payload.openingDays,
      orgId: fixture.organization.id,
      isActive: true,
    });

    await expect(
      prisma.service.findUnique({ where: { id: response.body.data.id } }),
    ).resolves.toMatchObject({
      orgId: fixture.organization.id,
      code: payload.code,
      queuePrefix: payload.queuePrefix,
      openingDays: payload.openingDays,
    });
  });

  it('returns services ordered by name', async () => {
    const fixture = await buildFixture();
    const suffix = uniqueSuffix();
    const zeta = await createService(fixture, {
      name: `Zeta Service ${suffix}`,
      code: `ZETA-${suffix}`,
      queuePrefix: 'ZET',
    });
    const alpha = await createService(fixture, {
      name: `Alpha Service ${suffix}`,
      code: `ALPHA-${suffix}`,
      queuePrefix: 'ALP',
    });

    const response = await request(server)
      .get('/api/service')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .expect(200);

    const names = (response.body.data as Array<Record<string, any>>)
      .map((service) => service.name)
      .filter((name) => name === zeta.name || name === alpha.name);

    expect(names).toEqual([alpha.name, zeta.name]);
  });

  it('fetches and updates an owned service, then deletes a fresh one', async () => {
    const fixture = await buildFixture();
    const token = await accessToken(fixture.manager);
    const created = await createService(fixture);

    await request(server)
      .get(`/api/service/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(server)
      .patch(`/api/service/${created.id}/edit`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Updated Service Name' })
      .expect(200);

    await expect(
      prisma.service.findUnique({ where: { id: created.id } }),
    ).resolves.toMatchObject({ name: 'Updated Service Name' });

    await request(server)
      .delete(`/api/service/${created.id}/delete`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(server)
      .get(`/api/service/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    await expect(
      prisma.service.findUnique({ where: { id: created.id } }),
    ).resolves.toBeNull();
  });

  it('rejects an invalid service time through the DTO/pipe', async () => {
    const fixture = await buildFixture();
    const payload = buildServicePayload(fixture, { openingTime: '9:00' });

    await request(server)
      .post('/api/service')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send(payload)
      .expect(400);
  });

  it('connects the service DTO with one representative invalid value', async () => {
    const fixture = await buildFixture();
    const payload = buildServicePayload(fixture, { avgTime: -1 });

    await request(server)
      .post('/api/service')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send(payload)
      .expect(400);
  });

  it('ignores mass-assignment fields and keeps the caller organization', async () => {
    const first = await buildFixture();
    const second = await buildFixture();
    const payload = buildServicePayload(first, {
      orgId: second.organization.id,
      id: 'attacker-controlled',
    });

    const response = await request(server)
      .post('/api/service')
      .set('Authorization', `Bearer ${await accessToken(first.manager)}`)
      .send(payload)
      .expect(201);

    expect(response.body.data.orgId).toBe(first.organization.id);
    await expect(
      prisma.service.findUnique({ where: { id: response.body.data.id } }),
    ).resolves.toMatchObject({ orgId: first.organization.id });
  });

  it('rejects unauthenticated and staff service requests', async () => {
    const fixture = await buildFixture();
    const staffToken = await accessToken(fixture.staff);

    await request(server).get('/api/service').expect(401);
    await request(server).post('/api/service').send({}).expect(401);

    await request(server)
      .get('/api/service')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(server)
      .post('/api/service')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({})
      .expect(403);
    await request(server)
      .get(`/api/service/${fixture.service.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(server)
      .patch(`/api/service/${fixture.service.id}/edit`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'Nope' })
      .expect(403);
    await request(server)
      .delete(`/api/service/${fixture.service.id}/delete`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
  });
});
