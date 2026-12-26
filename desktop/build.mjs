// Builds the laptop app into desktop/dist: the main part (runs in Node), the
// preload script, and the pages. The pages and the daily rules are the same
// files the browser extension uses (components/, lib/, entrypoints/background.ts);
// only 'wxt/browser' is swapped for a version that talks to Electron.
import { rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');

// A stamp shared by every file of one build, as in wxt.config.ts.
const define = {
  __BUILD__: JSON.stringify(String(Date.now())),
  'import.meta.env.FIREFOX': 'false',
};

const alias = (browserShim) => [
  { find: 'wxt/browser', replacement: resolve(here, browserShim) },
  { find: /^@\//, replacement: `${repo.replaceAll('\\', '/')}/` },
];

/** One file that runs in Node (the main part or the preload script). */
function nodeFile(entry, name, browserShim) {
  return build({
    configFile: false,
    root: here,
    logLevel: 'warn',
    define,
    publicDir: false,
    resolve: { alias: alias(browserShim) },
    ssr: { noExternal: true, external: ['electron'] },
    build: {
      ssr: entry,
      outDir: 'dist',
      emptyOutDir: false,
      target: 'node22',
      minify: false,
      rollupOptions: {
        external: ['electron'],
        output: { format: 'cjs', entryFileNames: name, codeSplitting: false },
      },
    },
  });
}

rmSync(resolve(here, 'dist'), { recursive: true, force: true });

await nodeFile('src/main/index.ts', 'main.cjs', 'src/main/browser.ts');
await nodeFile('src/preload.ts', 'preload.cjs', 'src/main/browser.ts');

await build({
  configFile: false,
  root: resolve(here, 'renderer'),
  base: '/',
  logLevel: 'warn',
  define,
  publicDir: resolve(repo, 'public'),
  plugins: [react()],
  resolve: { alias: alias('src/renderer/browser.ts') },
  build: {
    outDir: resolve(here, 'dist/renderer'),
    emptyOutDir: true,
    rollupOptions: {
      input: ['welcome', 'popup', 'recap', 'reminder', 'offscreen'].map((page) =>
        resolve(here, 'renderer', `${page}.html`),
      ),
    },
  },
});

console.log('Built desktop/dist');
