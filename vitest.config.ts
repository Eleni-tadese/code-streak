import { configDefaults, defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

// WxtVitest swaps the browser API for an in-memory fake, so storage code runs in Node.
// The server has its own tests and setup in server/.
export default defineConfig({
  plugins: [WxtVitest()],
  test: { exclude: [...configDefaults.exclude, 'server/**'] },
});
