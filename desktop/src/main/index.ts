/**
 * Code Streak for the laptop. The main part: it keeps running in the system
 * tray, checks the three sites and reminds, using the same rules as the
 * browser extension (entrypoints/background.ts), and serves the same pages.
 */
import './globals';
import { BrowserWindow, Menu, app, ipcMain, net, protocol, type IpcMainInvokeEvent, type Tray } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import background from '@/entrypoints/background';
import { announceStart, deliver, openUrl, startAlarms, store } from './browser';
import { ORIGIN, allowQuit, appFile, createTray, fitHeight, isAppUrl, openPage, signInWindow } from './shell';

/** Where the server sends the sign-in window at the end; the phone app uses the same address. */
const SIGN_IN_BACK = 'codestreak://auth';
/** Added when Windows starts the app at sign-in: no window then, only the tray icon. */
const HIDDEN = '--hidden';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// The pages may load only what ships with the app. They reach the web through
// this main part (see 'fetch' below), never directly.
const PAGE_RULES = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** The server a sign-in was last started on in this run, so the sign-in can read /me before it is saved. */
let signInServer = '';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(app.isPackaged ? 'com.codestreak.desktop' : process.execPath);
  app.on('second-instance', () => openPage('/welcome.html'));
  // No windows open is normal: the app stays in the tray.
  app.on('window-all-closed', () => undefined);
  app.on('before-quit', () => {
    allowQuit();
    store.flush();
  });
  void app.whenReady().then(start);
}

function start(): void {
  // Requests go through the system's network settings and certificates, like a browser's.
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    // A browser adds this by itself; GitHub answers 406 without it.
    if (!headers.has('Accept')) headers.set('Accept', '*/*');
    // Never with cookies, whatever the caller asked (SECURITY.md, rule 3).
    return net.fetch(input instanceof URL ? input.href : input, { ...init, headers, credentials: 'omit' });
  }) as typeof fetch;

  protocol.handle('app', servePage);
  Menu.setApplicationMenu(null);
  handlePages();
  store.onChanged((changes) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (isAppUrl(win.webContents.getURL())) win.webContents.send('storage:changed', changes);
    }
  });

  createTray(showTrayMenu);
  startAlarms();

  const firstRun = !store.get('appVersion').appVersion;
  if (firstRun && app.isPackaged) setStartAtLogin(true);

  const main = background as unknown as (() => void) | { main: () => void };
  if (typeof main === 'function') main();
  else main.main();

  if (!process.argv.includes(HIDDEN)) openPage('/welcome.html');
  announceStart();
}

async function servePage(request: Request): Promise<Response> {
  const file = new URL(request.url).host === 'code-streak' ? appFile(request.url) : null;
  if (file) {
    try {
      return new Response(await readFile(file), {
        headers: {
          'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
          'Content-Security-Policy': PAGE_RULES,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      // Falls through to "not found".
    }
  }
  return new Response('Not found', { status: 404 });
}

function showTrayMenu(tray: Tray): void {
  const startsAtLogin = app.getLoginItemSettings({ args: [HIDDEN] }).openAtLogin;
  tray.popUpContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open dashboard', click: () => openPage('/welcome.html') },
      { label: 'Your week', click: () => openPage('/recap.html') },
      { label: 'Check now', click: () => void deliver({ type: 'refresh' }) },
      { type: 'separator' },
      {
        label: 'Start when I sign in to this computer',
        type: 'checkbox',
        checked: startsAtLogin,
        // Only the installed app is registered, not a development run.
        enabled: app.isPackaged,
        click: (item) => setStartAtLogin(item.checked),
      },
      { type: 'separator' },
      {
        label: 'Quit Code Streak',
        click: () => {
          allowQuit();
          app.quit();
        },
      },
    ]),
  );
}

function setStartAtLogin(on: boolean): void {
  app.setLoginItemSettings({ openAtLogin: on, args: [HIDDEN] });
}

/** What the app's pages may ask of the main part. Other pages (the sign-in window) may ask nothing. */
function handlePages(): void {
  const handle = (channel: string, answer: (event: IpcMainInvokeEvent, ...args: any[]) => unknown) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!isAppUrl(event.senderFrame?.url ?? '')) throw new Error('Not allowed');
      return answer(event, ...args);
    });

  handle('storage:get', (_event, keys) => store.get(keys));
  handle('storage:set', (_event, items) => store.set(items));
  handle('storage:remove', (_event, keys) => store.remove(keys));
  handle('runtime:message', (_event, message) => deliver(message));
  handle('tabs:create', (_event, url) => {
    if (typeof url === 'string') openUrl(new URL(url, `${ORIGIN}/`).href);
  });

  handle('identity:auth', (_event, address) => {
    const url = new URL(String(address));
    if (!/^https?:$/.test(url.protocol) || url.pathname !== '/auth/github/start') throw new Error('Not a sign-in address');
    signInServer = url.origin;
    return signInWindow(url.href, SIGN_IN_BACK);
  });

  // The pages talk to one place on the web: the Code Streak server the user signed in to.
  handle('fetch', async (_event, request: { url: string; method?: string; headers?: Record<string, string>; body?: string }) => {
    const url = new URL(request.url);
    const account = store.get('account').account as { server?: string } | undefined;
    if (url.origin !== signInServer && url.origin !== account?.server) throw new Error('Not allowed');
    const response = await net.fetch(url.href, {
      method: request.method ?? 'GET',
      headers: request.headers,
      body: request.body,
      credentials: 'omit',
      signal: AbortSignal.timeout(30_000),
    });
    return {
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers],
      body: new Uint8Array(await response.arrayBuffer()),
    };
  });

  ipcMain.on('fit-height', (event, height) => {
    if (isAppUrl(event.senderFrame?.url ?? '') && typeof height === 'number') fitHeight(event.sender, height);
  });
}
