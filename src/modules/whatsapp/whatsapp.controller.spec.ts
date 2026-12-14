import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { EnvConfig } from '../../core/config/configuration.js';
import { WhatsAppController } from './whatsapp.controller.js';
import { WhatsAppService } from './whatsapp.service.js';

const APP_SECRET = 'test-app-secret';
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
              messages: [
                {
                  from: FROM,
                  id: MESSAGE_ID,
                  text: { body: 'hi' },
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

function sign(rawBody: string, secret = APP_SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

describe('WhatsAppController', () => {
  let app: INestApplication<App>;
  let server: App;
  const whatsappService = {
    handleWebhook: vi.fn(),
    verifyWebhook: vi.fn(),
  };
  const config = {
    get: vi.fn((key: string) =>
      key === 'whatsapp.appSecret' ? APP_SECRET : undefined,
    ),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [WhatsAppController],
      providers: [
        { provide: WhatsAppService, useValue: whatsappService },
        {
          provide: ConfigService,
          useValue: config as unknown as ConfigService<EnvConfig, true>,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication<INestApplication<App>>({
      rawBody: true,
    });
    await app.init();
    server = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    whatsappService.handleWebhook.mockResolvedValue('OK');
  });

  it('passes a signed webhook body to the WhatsApp service', async () => {
    const rawBody = JSON.stringify(createPayload());

    await request(server)
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('x-hub-signature-256', sign(rawBody))
      .send(rawBody)
      .expect(200);

    expect(whatsappService.handleWebhook).toHaveBeenCalledWith(createPayload());
  });

  it.each([
    ['a wrong signature', () => sign('{}')],
    ['a missing signature', () => undefined],
    ['an unsupported scheme', () => 'sha1=abcd'],
    ['a malformed digest', () => 'sha256=not-hex'],
  ])('rejects %s with 401', async (_name, buildSignature) => {
    const rawBody = JSON.stringify(createPayload());

    const signature = buildSignature();
    const pending = request(server)
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json');
    if (signature) pending.set('x-hub-signature-256', signature);

    await pending.send(rawBody).expect(401);
    expect(whatsappService.handleWebhook).not.toHaveBeenCalled();
  });
});
