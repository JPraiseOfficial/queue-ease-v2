import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import axios from 'axios';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { UserRole } from '../generated/prisma/enums.js';
import { configureApp } from '../src/bootstrap.js';
import { GlobalProvidersModule } from '../src/core/global-providers.module.js';
import { InfraModule } from '../src/core/infrastructure/infra.module.js';
import { PrismaService } from '../src/core/prisma/prisma.service.js';
import { AuthModule } from '../src/modules/auth/auth.module.js';
import { EMAIL_VERIFICATION_TOKEN_EXPIRES_IN } from '../src/modules/auth/auth.constants.js';
import type { SignupDto } from '../src/modules/auth/dto/signup.dto.js';
import { buildSignupDto } from './factories/auth.factory.js';
import { cleanupAuthTestData } from './helpers/auth-test-cleanup.js';

vi.mock('axios');

const TEST_DOMAIN = '@auth-test.queueease.local';
const ORG_NAME_PREFIX = 'Auth Test Org ';
let sequence = 0;

function uniqueSuffix() {
  sequence += 1;
  return `${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 7)}`;
}

function uniqueSignup(overrides: { email?: string } = {}): SignupDto {
  const suffix = uniqueSuffix();
  return buildSignupDto({
    user: {
      email: overrides.email ?? `manager-${suffix}${TEST_DOMAIN}`,
      phone: `080${`${Date.now()}${sequence}`.slice(-8)}`,
    },
    organization: {
      name: `${ORG_NAME_PREFIX}${suffix}`,
      email: `org-${suffix}@example.com`,
      orgCode: `T${suffix.replace(/[^a-z0-9]/gi, '').slice(-7)}`,
    },
  });
}

describe('Auth integration', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [InfraModule, AuthModule, GlobalProvidersModule],
    }).compile();

    const nestApp = moduleRef.createNestApplication();
    configureApp(nestApp);
    app = nestApp as INestApplication<App>;
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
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

  async function signup(payload: SignupDto = uniqueSignup()) {
    const response = await request(server)
      .post('/api/auth/signup')
      .send(payload)
      .expect(201);

    return { payload, response: response.body as Record<string, any> };
  }

  async function login(email: string, password: string) {
    const response = await request(server)
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);

    return response.body as Record<string, any>;
  }

  describe('signup', () => {
    it('returns 201 with token/refreshToken/user/organization and persists the real records', async () => {
      const { payload, response } = await signup();

      expect(response.status).toBe('success');
      expect(response.token).toEqual(expect.any(String));
      expect(response.refreshToken).toEqual(expect.any(String));
      expect(response.user).toBeDefined();
      expect(response.organization).toBeDefined();
      expect(response.user.password).toBeUndefined();

      const dbUser = await prisma.user.findUnique({
        where: { email: payload.user.email },
        include: { organization: true },
      });
      expect(dbUser?.role).toBe(UserRole.MANAGER);
      expect(dbUser?.password).not.toBe(payload.user.password);
      expect(dbUser?.orgId).toBe(response.organization.id);
      expect(axios.post).toHaveBeenCalled();

      await request(server)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${response.token}`)
        .send({ refreshToken: response.refreshToken })
        .expect(200);
    });

    it('returns 400 for a representative invalid DTO and writes nothing', async () => {
      const payload = uniqueSignup();
      payload.user.email = 'not-an-email';
      payload.user.password = '123';

      await request(server).post('/api/auth/signup').send(payload).expect(400);

      await expect(
        prisma.user.findUnique({ where: { email: payload.user.email } }),
      ).resolves.toBeNull();
      await expect(
        prisma.organization.findUnique({
          where: { name: payload.organization.name },
        }),
      ).resolves.toBeNull();
    });

    it('strips mass-assignment fields like role and isEmailVerified', async () => {
      const base = uniqueSignup();
      const payload = {
        ...base,
        user: {
          ...base.user,
          role: UserRole.ADMIN,
          isEmailVerified: true,
          serviceId: 'some-service',
        },
      } as unknown as SignupDto;

      const { response } = await signup(payload);

      const dbUser = await prisma.user.findUnique({
        where: { email: payload.user.email },
      });
      expect(dbUser?.role).toBe(UserRole.MANAGER);
      expect(dbUser?.isEmailVerified).toBe(false);
      expect(dbUser?.serviceId).toBeNull();
      expect(response.user.role).toBe(UserRole.MANAGER);
    });

    it('returns 409 for duplicate email, organization name, and organization code', async () => {
      const first = uniqueSignup();
      await signup(first);

      const duplicateEmail = uniqueSignup({ email: first.user.email });
      await request(server)
        .post('/api/auth/signup')
        .send(duplicateEmail)
        .expect(409);

      const duplicateOrgName = uniqueSignup();
      duplicateOrgName.organization.name = first.organization.name;
      await request(server)
        .post('/api/auth/signup')
        .send(duplicateOrgName)
        .expect(409);

      const duplicateOrgCode = uniqueSignup();
      duplicateOrgCode.organization.orgCode = first.organization.orgCode;
      await request(server)
        .post('/api/auth/signup')
        .send(duplicateOrgCode)
        .expect(409);
    });

    it('rolls back the organization when user creation fails and leaves no orphan user when organization creation fails', async () => {
      const existing = uniqueSignup();
      await signup(existing);

      const userConflict = uniqueSignup({ email: existing.user.email });
      await request(server)
        .post('/api/auth/signup')
        .send(userConflict)
        .expect(409);

      await expect(
        prisma.organization.findUnique({
          where: { name: userConflict.organization.name },
        }),
      ).resolves.toBeNull();

      const orgConflict = uniqueSignup();
      orgConflict.organization.name = existing.organization.name;
      await request(server)
        .post('/api/auth/signup')
        .send(orgConflict)
        .expect(409);

      await expect(
        prisma.user.findUnique({ where: { email: orgConflict.user.email } }),
      ).resolves.toBeNull();
    });

    it('allows only one of two concurrent signups with the same email', async () => {
      const payload = uniqueSignup();
      const competing = uniqueSignup({ email: payload.user.email });

      const [first, second] = await Promise.all([
        request(server).post('/api/auth/signup').send(payload),
        request(server).post('/api/auth/signup').send(competing),
      ]);

      expect([first.status, second.status].sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      await expect(
        prisma.user.count({ where: { email: payload.user.email } }),
      ).resolves.toBe(1);
    });
  });

  describe('login', () => {
    it('returns 200 with access and refresh tokens for valid credentials', async () => {
      const { payload } = await signup();

      const body = await login(payload.user.email, payload.user.password);

      expect(body.token).toEqual(expect.any(String));
      expect(body.refreshToken).toEqual(expect.any(String));
      expect(body.user.password).toBeUndefined();
    });

    it('returns 401 for a wrong password or nonexistent user', async () => {
      const { payload } = await signup();

      await request(server)
        .post('/api/auth/login')
        .send({ email: payload.user.email, password: 'wrong-password' })
        .expect(401);
      await request(server)
        .post('/api/auth/login')
        .send({ email: 'missing@example.com', password: 'password123' })
        .expect(401);
    });

    it('returns 400 for missing fields and empty strings', async () => {
      await request(server).post('/api/auth/login').send({}).expect(400);
      await request(server)
        .post('/api/auth/login')
        .send({ email: '', password: '' })
        .expect(400);
    });
  });

  describe('change-password', () => {
    it('persists the new hash, invalidating the old password and allowing the new one', async () => {
      const { payload, response } = await signup();

      await request(server)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${response.token}`)
        .send({
          oldPassword: payload.user.password,
          newPassword: 'brand-new-password',
        })
        .expect(200);

      await request(server)
        .post('/api/auth/login')
        .send({ email: payload.user.email, password: payload.user.password })
        .expect(401);
      await request(server)
        .post('/api/auth/login')
        .send({ email: payload.user.email, password: 'brand-new-password' })
        .expect(200);
    });

    it('returns 401 without a token and uses the token id rather than a body id', async () => {
      const first = await signup();
      const second = await signup();

      await request(server)
        .post('/api/auth/change-password')
        .send({
          oldPassword: first.payload.user.password,
          newPassword: 'brand-new-password',
        })
        .expect(401);

      await request(server)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${first.response.token}`)
        .send({
          oldPassword: first.payload.user.password,
          newPassword: 'brand-new-password',
          userId: second.response.user.id,
        })
        .expect(200);

      await request(server)
        .post('/api/auth/login')
        .send({
          email: first.payload.user.email,
          password: 'brand-new-password',
        })
        .expect(200);
      await request(server)
        .post('/api/auth/login')
        .send({
          email: second.payload.user.email,
          password: second.payload.user.password,
        })
        .expect(200);
    });

    it('returns 404 when the token user no longer exists', async () => {
      const { payload, response } = await signup();
      await prisma.user.delete({ where: { email: payload.user.email } });

      await request(server)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${response.token}`)
        .send({
          oldPassword: payload.user.password,
          newPassword: 'brand-new-password',
        })
        .expect(404);
    });

    it('returns 400 for a short new password and strips an extra userId', async () => {
      const { payload, response } = await signup();

      await request(server)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${response.token}`)
        .send({ oldPassword: payload.user.password, newPassword: '123' })
        .expect(400);

      await request(server)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${response.token}`)
        .send({
          oldPassword: payload.user.password,
          newPassword: 'brand-new-password',
          userId: 'some-other-user',
        })
        .expect(200);
    });
  });

  describe('refresh', () => {
    it('returns a new pair and rejects the old refresh token after rotation', async () => {
      const { payload } = await signup();
      const loginBody = await login(payload.user.email, payload.user.password);
      const refreshToken = loginBody.refreshToken as string;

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

      const stored = await prisma.refreshToken.findMany({});
      expect(JSON.stringify(stored)).not.toContain(refreshToken);
    });

    it('allows only one of two concurrent refreshes with the same token', async () => {
      const { payload } = await signup();
      const loginBody = await login(payload.user.email, payload.user.password);
      const refreshToken = loginBody.refreshToken as string;

      const [first, second] = await Promise.all([
        request(server).post('/api/auth/refresh').send({ refreshToken }),
        request(server).post('/api/auth/refresh').send({ refreshToken }),
      ]);

      expect([first.status, second.status].sort((a, b) => a - b)).toEqual([
        200, 401,
      ]);
    });
  });

  describe('verify-email', () => {
    it('persists the verified flag for a valid token', async () => {
      const { payload } = await signup();
      const dbUser = await prisma.user.findUnique({
        where: { email: payload.user.email },
      });
      const token = await jwtService.signAsync(
        { id: dbUser!.id },
        { expiresIn: EMAIL_VERIFICATION_TOKEN_EXPIRES_IN },
      );

      await request(server)
        .get('/api/auth/verify-email')
        .query({ token })
        .expect(200);

      await expect(
        prisma.user.findUnique({ where: { id: dbUser!.id } }),
      ).resolves.toMatchObject({ isEmailVerified: true });
    });

    it('returns 400 for an invalid or expired token', async () => {
      await request(server)
        .get('/api/auth/verify-email')
        .query({ token: 'not-a-valid-token' })
        .expect(400);
    });
  });

  describe('forgot-password', () => {
    it('upserts a reset token for a verified Manager', async () => {
      const { payload } = await signup();
      await prisma.user.update({
        where: { email: payload.user.email },
        data: { isEmailVerified: true },
      });

      await request(server)
        .post('/api/auth/forgot-password')
        .send({ email: payload.user.email })
        .expect(200);

      await expect(
        prisma.passwordResetToken.findUnique({
          where: { email: payload.user.email },
        }),
      ).resolves.not.toBeNull();
    });

    it('returns 403 for Staff and unverified accounts', async () => {
      const { payload } = await signup();
      await prisma.user.update({
        where: { email: payload.user.email },
        data: { role: UserRole.STAFF, isEmailVerified: true },
      });

      await request(server)
        .post('/api/auth/forgot-password')
        .send({ email: payload.user.email })
        .expect(403);

      await prisma.user.update({
        where: { email: payload.user.email },
        data: { role: UserRole.MANAGER, isEmailVerified: false },
      });

      await request(server)
        .post('/api/auth/forgot-password')
        .send({ email: payload.user.email })
        .expect(403);
    });
  });

  describe('reset-password', () => {
    it('deletes the token after success and cannot reuse it', async () => {
      const { payload } = await signup();
      const token = `reset-${uniqueSuffix()}`;
      await prisma.passwordResetToken.create({
        data: {
          email: payload.user.email,
          token,
          expiry: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      await request(server)
        .post('/api/auth/reset-password')
        .query({ token })
        .send({ newPassword: 'reset-password-123' })
        .expect(200);

      await expect(
        prisma.passwordResetToken.findUnique({
          where: { email: payload.user.email },
        }),
      ).resolves.toBeNull();

      await request(server)
        .post('/api/auth/reset-password')
        .query({ token })
        .send({ newPassword: 'reset-password-456' })
        .expect(400);
    });

    it('returns 400 for an invalid token', async () => {
      await request(server)
        .post('/api/auth/reset-password')
        .query({ token: 'not-a-reset-token' })
        .send({ newPassword: 'reset-password-123' })
        .expect(400);
    });
  });

  describe('logout', () => {
    it('revokes the persisted refresh session and rejects it afterwards', async () => {
      const { payload } = await signup();
      const loginBody = await login(payload.user.email, payload.user.password);
      const refreshToken = loginBody.refreshToken as string;

      await request(server)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${loginBody.token}`)
        .send({ refreshToken })
        .expect(200);

      await request(server)
        .post('/api/auth/refresh')
        .send({ refreshToken })
        .expect(401);
    });

    it('returns 401 without a token', async () => {
      await request(server).post('/api/auth/logout').expect(401);
    });
  });
});
