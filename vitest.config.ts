import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const fromRoot = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@aso/config/admin': fromRoot('./packages/config/src/admin.ts'),
      '@aso/config/fixture-password': fromRoot('./packages/config/src/fixture-password.ts'),
      '@aso/config/password-policy': fromRoot('./packages/config/src/password-policy.ts'),
      '@aso/config/public': fromRoot('./packages/config/src/public.ts'),
      '@aso/config/web': fromRoot('./packages/config/src/web.ts'),
      '@aso/config/worker': fromRoot('./packages/config/src/worker.ts'),
      '@aso/logging': fromRoot('./packages/logging/src/index.ts'),
    },
  },
  test: {
    clearMocks: true,
    coverage: {
      include: ['apps/**/src/**/*.ts', 'packages/**/src/**/*.ts'],
      provider: 'v8',
      reporter: ['text', 'json-summary'],
    },
    environment: 'node',
    exclude: ['**/.next/**', '**/dist/**', '**/node_modules/**'],
    include: ['apps/**/*.test.ts', 'packages/**/*.test.ts', 'scripts/**/*.test.mjs'],
    passWithNoTests: false,
    restoreMocks: true,
    testTimeout: 10_000,
  },
});
