import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import axios from 'axios';
import type { MockInstance } from 'vitest';
import type { EnvConfig } from '../../core/config/configuration.js';
import { WHATSAPP_JOB_NAMES, whatsappJobId } from './whatsapp.constants.js';
import type { WhatsAppIncomingJobData } from './whatsapp.types.js';
import { WhatsAppService } from './whatsapp.service.js';

const FROM = '2348012345678';
const MESSAGE_ID = 'wamid-1';

function createPayload() {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: 'phone-number-id' },
              contacts: [{ profile: { name: 'Jane Doe' } }],
              messages: [
                {
                  from: FROM,
                  id: MESSAGE_ID,
                  text: { body: '  ACME  ' },
                  type: 'text',
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe('WhatsAppService', () => {
  let service: WhatsAppService;
  let queue: { add: ReturnType<typeof vi.fn> };
  let postSpy: MockInstance<typeof axios.post>;
  const config = {
    get: vi.fn((key: string) => {
      if (key === 'whatsapp.verifyToken') return 'verify-token';
      if (key === 'whatsapp.phoneNumberId') return 'config-phone-id';
      if (key === 'whatsapp.token') return 'access-token';
      return undefined;
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queue = { add: vi.fn().mockResolvedValue({ id: 'job-1' }) };
    postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: {} } as never);
    service = new WhatsAppService(
      config as unknown as ConfigService<EnvConfig, true>,
      queue as unknown as Queue<WhatsAppIncomingJobData>,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enqueues a valid message once with the wamid as its idempotency key', async () => {
    await expect(service.handleWebhook(createPayload())).resolves.toBe('OK');

    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      WHATSAPP_JOB_NAMES.INCOMING_MESSAGE,
      {
        from: FROM,
        messageId: MESSAGE_ID,
        phoneNumberId: 'phone-number-id',
        text: 'ACME',
        profileName: 'Jane Doe',
      },
      expect.objectContaining({ jobId: whatsappJobId(MESSAGE_ID) }),
    );
  });

  const ignoredPayloads: Array<[string, (payload: any) => void]> = [
    ['a non-WhatsApp payload', (payload) => (payload.object = 'page')],
    [
      'a delivery status update',
      (payload) => (payload.entry[0].changes[0].field = 'statuses'),
    ],
    [
      'a message without a sender',
      (payload) => delete payload.entry[0].changes[0].value.messages[0].from,
    ],
    [
      'a message without a phone number id',
      (payload) => delete payload.entry[0].changes[0].value.metadata,
    ],
  ];

  it.each(ignoredPayloads)('ignores %s', async (_name, mutate) => {
    const payload = createPayload();
    mutate(payload);

    await expect(service.handleWebhook(payload)).resolves.toBe('OK');
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('returns the challenge for a valid subscription', async () => {
    await expect(
      service.verifyWebhook('subscribe', 'verify-token', 'challenge-1'),
    ).resolves.toBe('challenge-1');
  });

  it('rejects an invalid subscription token', async () => {
    await expect(
      service.verifyWebhook('subscribe', 'wrong-token', 'challenge-1'),
    ).resolves.toBeNull();
  });

  it('sends a reply through the phone number id from the job', async () => {
    await service.sendMessage(FROM, 'Hello', 'job-phone-id');

    expect(postSpy).toHaveBeenCalledWith(
      'https://graph.facebook.com/v22.0/job-phone-id/messages',
      {
        messaging_product: 'whatsapp',
        to: FROM,
        type: 'text',
        text: { body: 'Hello' },
      },
      {
        headers: {
          Authorization: 'Bearer access-token',
          'Content-Type': 'application/json',
        },
      },
    );
  });
});
