export interface EnvConfig {
  app: {
    name: string;
    env: string;
    port: number;
    url: string;
    frontendUrl: string;
  };
  database: {
    url: string;
  };
  redis: {
    host: string;
    port: number;
    password?: string;
  };
  jwt: {
    secret: string;
  };
  bcrypt: {
    salt: number;
  };
  mlEngineURL: string;
  brevo: {
    apiKey: string;
    sender: {
      name: string;
      email: string;
    };
  };
  whatsapp: {
    token: string;
    phoneNumberId: string;
    businessAccountId: string;
    verifyToken: string;
    appSecret: string;
  };
}

export default () =>
  ({
    app: {
      name: process.env.APP_NAME ?? 'QueueEase',
      env: process.env.NODE_ENV ?? 'development',
      port: parseInt(process.env.PORT ?? '3000'),
      url: process.env.APP_URL ?? 'localhost',
      frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    },
    database: {
      url: process.env.DATABASE_URL ?? '',
    },
    redis: {
      host: process.env.REDIS_HOST ?? '',
      port: parseInt(process.env.REDIS_PORT ?? '6379'),
      password: process.env.REDIS_PASSWORD,
    },
    jwt: {
      secret: process.env.JWT_SECRET ?? '',
    },
    bcrypt: {
      salt: Number(process.env.BCRYPT_SALT ?? 10),
    },
    mlEngineURL: process.env.ML_ENGINE_URL ?? '',
    brevo: {
      apiKey: process.env.BREVO_API_KEY ?? '',
      sender: {
        name: process.env.BREVO_SENDER_NAME ?? 'QueueEase',
        email: process.env.BREVO_SENDER_EMAIL ?? '',
      },
    },
    whatsapp: {
      token: process.env.WHATSAPP_TOKEN ?? '',
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? '',
      businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? '',
      verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? '',
      appSecret: process.env.WHATSAPP_APP_SECRET ?? '',
    },
  }) satisfies EnvConfig;
