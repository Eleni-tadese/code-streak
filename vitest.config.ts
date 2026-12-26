import { configDefaults, defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

// WxtVitest swaps the browser API for an in-memory fake, so storage code runs in Node.
// The server and the phone app have their own setups in server/ and mobile/.
export default defineConfig({
  plugins: [WxtVitest()],
  test: { exclude: [...configDefaults.exclude, 'server/**', 'mobile/**', 'desktop/**'] },
});
