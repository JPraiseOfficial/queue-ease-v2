import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../core/config/configuration.js';
import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const config = {
    get: vi.fn().mockReturnValue(4),
  } as unknown as ConfigService<EnvConfig, true>;
  const service = new PasswordService(config);

  it('hashes and verifies passwords, rejecting the wrong password', async () => {
    const passwordHash = await service.hashPassword('secure password');

    expect(passwordHash).not.toBe('secure password');
    await expect(
      service.verifyPassword('secure password', passwordHash),
    ).resolves.toBe(true);
    await expect(
      service.verifyPassword('incorrect password', passwordHash),
    ).resolves.toBe(false);
  });

  it('fails predictably for a malformed stored hash', async () => {
    await expect(
      service.verifyPassword('password', 'not-a-bcrypt-hash'),
    ).resolves.toBe(false);
  });
});
