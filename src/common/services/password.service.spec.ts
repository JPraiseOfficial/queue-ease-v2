import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('hashes and verifies passwords', async () => {
    vi.stubEnv('BCRYPT_SALT', '4');
    const passwordHash = await service.hashPassword('secure password');

    expect(passwordHash).not.toBe('secure password');
    await expect(
      service.verifyPassword('secure password', passwordHash),
    ).resolves.toBe(true);
    await expect(
      service.verifyPassword('incorrect password', passwordHash),
    ).resolves.toBe(false);
  });

  it('rejects invalid bcrypt salt configuration', async () => {
    vi.stubEnv('BCRYPT_SALT', '3');

    await expect(service.hashPassword('secure password')).rejects.toThrow(
      'BCRYPT_SALT must be an integer of at least 4',
    );
  });
});
