import { defineConfig } from 'vitest/config';

// The server's own test setup, so Vitest does not pick up the extension's config one folder up.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'] },
});
