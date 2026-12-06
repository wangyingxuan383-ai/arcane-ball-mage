import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'e2e', 'tests/lint/fixtures/**'],
    environment: 'node',
    testTimeout: 15000,
  },
});
