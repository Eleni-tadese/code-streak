import { defineConfig } from 'wxt';

// A stamp shared by every file of one build, so a page can tell if the background script is older.
const BUILD = String(Date.now());

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ define: { __BUILD__: JSON.stringify(BUILD) } }),
  manifest: ({ browser }) => ({
    name: 'Code Streak',
    description:
      'Your daily LeetCode, Codeforces and GitHub goal, checked against your real public activity.',
    permissions: [
      'storage',
      'alarms',
      'notifications',
      // Chrome needs a hidden "offscreen" page to play the reminder sound; Firefox does not.
      ...(browser === 'firefox' ? [] : ['offscreen']),
    ],
    host_permissions: [
      'https://leetcode.com/*',
      'https://codeforces.com/*',
      'https://github.com/*',
    ],
    // Only for the optional sign-in to a Code Streak server. Nothing is asked at install:
    // the browser asks for identity and the one server address when the user clicks Sign in.
    // Firefox's manifest version 2 keeps host patterns in optional_permissions.
    ...(browser === 'firefox'
      ? { optional_permissions: ['identity', 'https://*/*', 'http://*/*'] }
      : { optional_permissions: ['identity'], optional_host_permissions: ['https://*/*', 'http://*/*'] }),
  }),
});
