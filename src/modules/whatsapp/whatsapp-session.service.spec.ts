import type { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../core/config/configuration.js';

const mocks = vi.hoisted(() => ({
  client: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    quit: vi.fn(),
  },
}));

vi.mock('ioredis', () => ({
  Redis: class {
    get = mocks.client.get;
    set = mocks.client.set;
    del = mocks.client.del;
    quit = mocks.client.quit;
  },
}));

const { WhatsAppSessionService } =
  await import('./whatsapp-session.service.js');

const FROM = '2348012345678';
const KEY = `bot:session:${FROM}`;

describe('WhatsAppSessionService', () => {
  let service: InstanceType<typeof WhatsAppSessionService>;
  const config = {
    get: vi.fn((key: string) => {
      if (key === 'redis.host') return 'localhost';
      if (key === 'redis.port') return 6379;
      return undefined;
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new WhatsAppSessionService(
      config as unknown as ConfigService<EnvConfig, true>,
    );
  });

  it('reads a session and treats missing or malformed data as absent', async () => {
    mocks.client.get
      .mockResolvedValueOnce(JSON.stringify({ step: 'select_org' }))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('{not-json')
      .mockResolvedValueOnce(JSON.stringify('not-a-session'));

    await expect(service.get(FROM)).resolves.toEqual({ step: 'select_org' });
    await expect(service.get(FROM)).resolves.toBeNull();
    await expect(service.get(FROM)).resolves.toBeNull();
    await expect(service.get(FROM)).resolves.toBeNull();
    expect(mocks.client.get).toHaveBeenCalledWith(KEY);
  });

  it('writes the session with the 30 minute TTL', async () => {
    const session = { step: 'select_service' as const, orgId: 'org-1' };

    await service.set(FROM, session);

    expect(mocks.client.set).toHaveBeenCalledWith(
      KEY,
      JSON.stringify(session),
      'EX',
      1_800,
    );
  });
});
