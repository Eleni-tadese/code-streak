import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

// WxtVitest swaps the browser API for an in-memory fake, so storage code runs in Node.
export default defineConfig({
  plugins: [WxtVitest()],
});
