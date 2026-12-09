import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  envDir: './',
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    setupFiles: ['./test/config/setup-env.ts'],
    globalSetup: ['./test/config/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
