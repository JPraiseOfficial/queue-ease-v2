import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  validateSync,
} from 'class-validator';

enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
  Provision = 'provision',
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @Min(0)
  @Max(65535)
  @IsOptional()
  PORT: number = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsString()
  @IsNotEmpty()
  JWT_SECRET: string;

  @IsInt()
  @Min(4)
  BCRYPT_SALT: number = 10;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  @IsOptional()
  REDIS_PORT: number = 6379;

  @IsString()
  @IsOptional()
  REDIS_PASSWORD?: string;

  @IsUrl({ require_tld: false })
  @IsNotEmpty()
  ML_ENGINE_URL: string;

  @IsString()
  @IsOptional()
  APP_NAME: string = 'QueueEase';

  @IsUrl({ require_tld: false })
  @IsOptional()
  APP_URL: string = 'http://localhost:3000';

  @IsUrl({ require_tld: false })
  @IsOptional()
  FRONTEND_URL: string = 'http://localhost:3000';

  @IsString()
  @IsNotEmpty()
  BREVO_API_KEY: string;

  @IsString()
  @IsNotEmpty()
  BREVO_SENDER_NAME: string;

  @IsString()
  @IsNotEmpty()
  BREVO_SENDER_EMAIL: string;

  @IsString()
  @IsNotEmpty()
  WHATSAPP_TOKEN: string;

  @IsNumber()
  @IsNotEmpty()
  WHATSAPP_PHONE_NUMBER_ID: number;

  @IsString()
  @IsNotEmpty()
  WHATSAPP_BUSINESS_ACCOUNT_ID: string;

  @IsString()
  @IsNotEmpty()
  WHATSAPP_VERIFY_TOKEN: string;

  @IsString()
  @IsNotEmpty()
  WHATSAPP_APP_SECRET: string;
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const messages = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('; ');
    throw new Error(`Config validation error: ${messages}`);
  }

  return validatedConfig;
}
