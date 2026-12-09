import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export default async function setup() {
  const envFile = resolve(process.cwd(), '.env.test');

  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
    process.env.NODE_ENV = 'test';
  }

  // The spawned Prisma process inherits the test DATABASE_URL above.
  // prisma.config.ts loads dotenv, which does not override an existing value.
  execSync('npx prisma db push', {
    stdio: 'inherit',
    env: process.env,
  });
}
