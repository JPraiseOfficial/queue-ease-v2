import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import axios from 'axios';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { UserRole } from '../generated/prisma/enums.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import type { SignupDto } from '../src/modules/auth/dto/signup.dto.js';
import { buildSignupDto } from './factories/auth.factory.js';
import { cleanupAuthTestData } from './helpers/auth-test-cleanup.js';

vi.mock('axios');

const TEST_DOMAIN = '@auth-e2e.queueease.local';
const ORG_NAME_PREFIX = 'E2E Auth Org ';
let sequence = 0;

function uniqueSuffix() {
  sequence += 1;
  return `${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 7)}`;
}

function uniqueSignup(): SignupDto {
  const suffix = uniqueSuffix();
  return buildSignupDto({
    user: {
      email: `manager-${suffix}${TEST_DOMAIN}`,
      phone: `080${`${Date.now()}${sequence}`.slice(-8)}`,
    },
    organization: {
      name: `${ORG_NAME_PREFIX}${suffix}`,
      email: `org-${suffix}@example.com`,
      orgCode: `E${suffix.replace(/[^a-z0-9]/gi, '').slice(-7)}`,
    },
  });
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const nestApp = moduleRef.createNestApplication();
    configureApp(nestApp);
    app = nestApp as INestApplication<App>;
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as App;
  });

  beforeEach(() => {
    vi.mocked(axios.post).mockResolvedValue({ data: {} });
  });

  afterEach(async () => {
    await cleanupAuthTestData(prisma, {
      emailDomain: TEST_DOMAIN,
      orgNamePrefix: ORG_NAME_PREFIX,
    });
    vi.mocked(axios.post).mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('signup journey: creates records and the access token works on a protected route', async () => {
    const payload = uniqueSignup();

    const response = await request(server)
      .post('/api/auth/signup')
      .send(payload)
      .expect(201);

    expect(response.body.status).toBe('success');
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.refreshToken).toEqual(expect.any(String));
    expect(response.body.user.password).toBeUndefined();

    const dbUser = await prisma.user.findUnique({
      where: { email: payload.user.email },
    });
    expect(dbUser?.role).toBe(UserRole.MANAGER);
    expect(dbUser?.password).not.toBe(payload.user.password);

    const profile = await request(server)
      .get('/api/user/profile')
      .set('Authorization', `Bearer ${response.body.token}`)
      .expect(200);

    expect(profile.body.data.email).toBe(payload.user.email);
  });

  it('login journey: returns a token that works on a protected route', async () => {
    const payload = uniqueSignup();
    await request(server).post('/api/auth/signup').send(payload).expect(201);

    const response = await request(server)
      .post('/api/auth/login')
      .send({ email: payload.user.email, password: payload.user.password })
      .expect(200);

    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.refreshToken).toEqual(expect.any(String));

    await request(server)
      .get('/api/user/profile')
      .set('Authorization', `Bearer ${response.body.token}`)
      .expect(200);
  });

  it('refresh journey: rotates the pair and rejects the old refresh token', async () => {
    const payload = uniqueSignup();
    await request(server).post('/api/auth/signup').send(payload).expect(201);

    const loginResponse = await request(server)
      .post('/api/auth/login')
      .send({ email: payload.user.email, password: payload.user.password })
      .expect(200);

    const refreshToken = loginResponse.body.refreshToken as string;
    expect(refreshToken).toEqual(expect.any(String));

    const refreshed = await request(server)
      .post('/api/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(refreshed.body.token ?? refreshed.body.accessToken).toEqual(
      expect.any(String),
    );
    expect(refreshed.body.refreshToken).toEqual(expect.any(String));

    await request(server)
      .post('/api/auth/refresh')
      .send({ refreshToken })
      .expect(401);
  });
});
