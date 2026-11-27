export interface EnvConfig {
  app: {
    env: string;
    port: number;
    url: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
  };
  mlEngineURL: string;
  brevo: {
    apiKey: string;
    sender: string;
  };
  whatsapp: {
    token: string;
    phoneNumberId: string;
    businessAccountId: string;
    verifyToken: string;
  };
}

export default () =>
  ({
    app: {
      env: process.env.NODE_ENV ?? 'development',
      port: parseInt(process.env.PORT ?? '3000'),
      url: process.env.APP_URL ?? 'localhost',
    },
    jwt: {
      secret: process.env.JWT_SECRET ?? '',
      expiresIn: process.env.JWT_EXPIRES_IN ?? '24h',
    },
    mlEngineURL: process.env.ML_ENGINE_URL ?? '',
    brevo: {
      apiKey: process.env.BREVO_API_KEY ?? '',
      sender: process.env.BREVO_SENDER ?? 'QueueEase',
    },
    whatsapp: {
      token: process.env.WHATSAPP_TOKEN ?? '',
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? '',
      businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? '',
      verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? '',
    },
  }) satisfies EnvConfig;
