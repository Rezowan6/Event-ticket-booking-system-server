import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.{idea,git,cache,temp}/**',
      '**/tests/integration/**',
    ],
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
