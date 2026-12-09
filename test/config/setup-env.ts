import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envFile = resolve(process.cwd(), '.env.test');

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
  // The file is shared by integration/e2e runs; keep the runtime in test mode.
  process.env.NODE_ENV = 'test';
}
