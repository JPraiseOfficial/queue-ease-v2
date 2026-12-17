import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { User } from '../generated/prisma/client.js';
import { UserRole } from '../generated/prisma/enums.js';
import { configureApp } from '../src/bootstrap.js';
import { GlobalProvidersModule } from '../src/core/global-providers.module.js';
import { InfraModule } from '../src/core/infrastructure/infra.module.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import { AuthModule } from '../src/modules/auth/auth.module.js';
import { UserModule } from '../src/modules/user/user.module.js';
import {
  cleanupTicketQueueTestData,
  createTicketQueueFixture,
  type TicketQueueFixture,
} from './helpers/ticket-queue-fixtures.js';

const TEST_DOMAIN = '@user-integration.queueease.local';
const ORG_NAME_PREFIX = 'User Integration Org ';
let sequence = 0;

function uniqueSuffix() {
  sequence += 1;
  return `${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 7)}`;
}

function uniquePhone() {
  return `080${Math.floor(Math.random() * 1_000_000_000)
    .toString()
    .padStart(9, '0')}`;
}

describe('User integration', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [InfraModule, AuthModule, UserModule, GlobalProvidersModule],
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

  function buildCreatePayload(fixture: TicketQueueFixture) {
    return {
      name: 'Desk Officer',
      email: `created-${uniqueSuffix()}${TEST_DOMAIN}`,
      phone: uniquePhone(),
      password: 'plain-password',
      role: UserRole.STAFF,
      serviceId: fixture.service.id,
    };
  }

  async function createUser(
    fixture: TicketQueueFixture,
    payload = buildCreatePayload(fixture),
  ) {
    const response = await request(server)
      .post('/api/user')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send(payload)
      .expect(201);

    return { payload, body: response.body as Record<string, any> };
  }

  it('creates a staff user for a service in the caller organization', async () => {
    const fixture = await buildFixture();
    const { payload, body } = await createUser(fixture);

    expect(body.data).toMatchObject({
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      role: UserRole.STAFF,
    });
    expect(body.data.password).toBeUndefined();

    const stored = await prisma.user.findUnique({
      where: { email: payload.email },
    });
    expect(stored).toMatchObject({
      orgId: fixture.organization.id,
      serviceId: fixture.service.id,
      role: UserRole.STAFF,
    });
    expect(stored?.password).not.toBe(payload.password);
  });

  it('lists and fetches the created user without exposing a password', async () => {
    const fixture = await buildFixture();
    const { body } = await createUser(fixture);
    const id = body.data.id as string;

    const list = await request(server)
      .get('/api/user')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .expect(200);

    const listed = (list.body.data as Array<Record<string, any>>).find(
      (user) => user.id === id,
    );
    expect(listed).toBeDefined();
    expect(listed?.password).toBeUndefined();
    expect(listed?.service).toMatchObject({ id: fixture.service.id });

    const fetched = await request(server)
      .get(`/api/user/${id}`)
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .expect(200);

    expect(fetched.body.data).toMatchObject({
      id,
      orgId: fixture.organization.id,
    });
    expect(fetched.body.data.password).toBeUndefined();
  });

  it('retrieves and updates the authenticated profile', async () => {
    const fixture = await buildFixture();

    const profile = await request(server)
      .get('/api/user/profile')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .expect(200);
    expect(profile.body.data.password).toBeUndefined();

    const name = `Updated Manager ${uniqueSuffix()}`;
    await request(server)
      .patch('/api/user/profile/edit')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({ name })
      .expect(200);

    await expect(
      prisma.user.findUnique({ where: { id: fixture.manager.id } }),
    ).resolves.toMatchObject({ name });
  });

  it('persists user edit, role change, and delete through the routes', async () => {
    const fixture = await buildFixture();
    const { body } = await createUser(fixture);
    const id = body.data.id as string;
    const managerToken = await accessToken(fixture.manager);

    await request(server)
      .patch(`/api/user/${id}/edit`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'Updated Desk Officer' })
      .expect(200);

    await request(server)
      .patch(`/api/user/${id}/role`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ role: UserRole.ADMIN })
      .expect(200);

    await expect(
      prisma.user.findUnique({ where: { id } }),
    ).resolves.toMatchObject({
      name: 'Updated Desk Officer',
      role: UserRole.ADMIN,
    });

    await request(server)
      .delete(`/api/user/${id}/delete`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);

    await request(server)
      .get(`/api/user/${id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(404);

    await expect(prisma.user.findUnique({ where: { id } })).resolves.toBeNull();
  });

  it('connects the user DTO with one representative invalid value', async () => {
    const fixture = await buildFixture();
    const payload = buildCreatePayload(fixture);

    await request(server)
      .post('/api/user')
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({ ...payload, serviceId: 'not-a-uuid' })
      .expect(400);

    await expect(
      prisma.user.findUnique({ where: { email: payload.email } }),
    ).resolves.toBeNull();
  });

  it('strips protected fields from update requests', async () => {
    const fixture = await buildFixture();
    const { payload, body } = await createUser(fixture);
    const id = body.data.id as string;
    const original = await prisma.user.findUnique({ where: { id } });

    await request(server)
      .patch(`/api/user/${id}/edit`)
      .set('Authorization', `Bearer ${await accessToken(fixture.manager)}`)
      .send({
        name: 'Renamed User',
        role: UserRole.ADMIN,
        password: 'hijacked-password',
        email: 'hijacked@example.com',
        orgId: 'attacker-org',
      })
      .expect(200);

    await expect(
      prisma.user.findUnique({ where: { id } }),
    ).resolves.toMatchObject({
      name: 'Renamed User',
      role: original?.role,
      email: payload.email,
      orgId: fixture.organization.id,
      password: original?.password,
    });
  });

  it('rejects unauthenticated and staff-only management requests', async () => {
    const fixture = await buildFixture();
    const staffToken = await accessToken(fixture.staff);

    await request(server).get('/api/user/profile').expect(401);
    await request(server).post('/api/user').send({}).expect(401);

    await request(server)
      .post('/api/user')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(buildCreatePayload(fixture))
      .expect(403);

    await request(server)
      .get('/api/user')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(server)
      .get(`/api/user/${fixture.manager.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(server)
      .patch('/api/user/profile/edit')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'Nope' })
      .expect(403);

    await request(server)
      .patch(`/api/user/${fixture.manager.id}/role`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ role: UserRole.ADMIN })
      .expect(403);

    await request(server)
      .delete(`/api/user/${fixture.manager.id}/delete`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(server)
      .get('/api/user/profile')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
  });
});
