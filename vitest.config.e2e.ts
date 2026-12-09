import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  envDir: './',
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['./test/config/setup-env.ts'],
    globalSetup: ['./test/config/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
