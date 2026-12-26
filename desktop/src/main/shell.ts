/**
 * Everything the laptop app shows: the dashboard window, the small window that
 * opens from the tray icon, the reminder window, system notifications, the
 * chime and the sign-in window.
 */
import { BrowserWindow, Notification, Tray, screen, session, shell, type WebContents } from 'electron';
import { join } from 'node:path';

/** The pages are served from here by the app itself (see index.ts); nothing is loaded from the web. */
export const ORIGIN = 'app://code-streak';
export const PAGES = join(__dirname, 'renderer');

const POPUP_WIDTH = 300;
const preload = join(__dirname, 'preload.cjs');
const webPreferences = { preload, contextIsolation: true, sandbox: true, nodeIntegration: false };
const icon = join(PAGES, 'icon', '128.png');

let mainWindow: BrowserWindow | null = null;
let popup: BrowserWindow | null = null;
let popupClosedAt = 0;
let tray: Tray | null = null;
let soundWindow: BrowserWindow | null = null;
let quitting = false;
const small = new Map<number, BrowserWindow>();
const shown = new Map<string, Notification>();

export const appUrl = (path: string) => new URL(path, `${ORIGIN}/`).href;
export const isAppUrl = (url: string) => url.startsWith(`${ORIGIN}/`);

/** The file behind an app address, or null when it points outside the pages folder. */
export function appFile(url: string): string | null {
  const { pathname } = new URL(url);
  const file = join(PAGES, decodeURIComponent(pathname));
  return file.startsWith(PAGES) ? file : null;
}

export function allowQuit(): void {
  quitting = true;
}

/** Web links open in the user's own browser, never inside the app. */
export function openExternal(url: string): void {
  if (/^https?:\/\//.test(url)) void shell.openExternal(url);
}

/** Keeps a window on the app's own pages. */
function keepInside(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) openPage(new URL(url).pathname);
    else openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });
}

/** Shows the dashboard window on a page such as '/welcome.html', in front. */
export function openPage(path: string): void {
  const url = appUrl(path);
  if (!mainWindow) {
    // As large as is comfortable, but always inside the screen (the taskbar stays free).
    const area = screen.getPrimaryDisplay().workArea;
    mainWindow = new BrowserWindow({
      width: Math.min(1180, area.width - 80),
      height: Math.min(860, area.height - 40),
      center: true,
      minWidth: 420,
      minHeight: 480,
      show: false,
      title: 'Code Streak',
      icon,
      autoHideMenuBar: true,
      backgroundColor: '#fbf8f3',
      webPreferences,
    });
    keepInside(mainWindow.webContents);
    // Closing the window keeps the app in the tray, so reminders still come.
    mainWindow.on('close', (event) => {
      if (quitting) return;
      event.preventDefault();
      mainWindow?.hide();
    });
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
    void mainWindow.loadURL(url);
    mainWindow.once('ready-to-show', () => mainWindow?.show());
    return;
  }
  if (mainWindow.webContents.getURL().split('#')[0] !== url) void mainWindow.loadURL(url);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** The tray icon. A click opens the small summary; the menu comes from index.ts. */
export function createTray(showMenu: (tray: Tray) => void): void {
  tray = new Tray(join(PAGES, 'icon', '32.png'));
  tray.setToolTip('Code Streak');
  tray.on('click', togglePopup);
  tray.on('double-click', () => openPage('/welcome.html'));
  tray.on('right-click', () => tray && showMenu(tray));
}

/** The tray flame takes the colour of the day, like the toolbar icon of the extension. */
export function setTrayIcon(path: string): void {
  const file = appFile(appUrl(path));
  if (file) tray?.setImage(file);
}

export function setTrayText(text: string): void {
  tray?.setToolTip(text ? `Code Streak: ${text}` : 'Code Streak');
}

function togglePopup(): void {
  if (popup) return popup.close();
  // A click on the tray icon first takes focus from the open popup, which closes it. Do not reopen it.
  if (Date.now() - popupClosedAt < 300) return;
  popup = new BrowserWindow({
    width: POPUP_WIDTH,
    height: 420,
    useContentSize: true,
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#fbf8f3',
    webPreferences,
  });
  const win = popup;
  keepInside(win.webContents);
  win.on('blur', () => win.close());
  win.on('closed', () => {
    popup = null;
    popupClosedAt = Date.now();
  });
  void win.loadURL(appUrl('/popup.html'));
  win.once('ready-to-show', () => {
    placeByTray(win);
    win.show();
    win.focus();
  });
}

/** Puts the popup beside the tray icon, on whichever edge the taskbar is. */
function placeByTray(win: BrowserWindow): void {
  if (!tray) return;
  const at = tray.getBounds();
  const area = screen.getDisplayMatching(at).workArea;
  const { width, height } = win.getBounds();
  const x = Math.round(Math.min(Math.max(at.x + at.width / 2 - width / 2, area.x + 8), area.x + area.width - width - 8));
  const below = at.y < area.y + area.height / 2;
  const y = below ? at.y + at.height + 8 : Math.max(at.y - height - 8, area.y + 8);
  win.setPosition(x, Math.round(Math.min(y, area.y + area.height - height - 8)));
}

/** A small page says how tall its content is, so its window fits it. */
export function fitHeight(contents: WebContents, height: number): void {
  const win = BrowserWindow.fromWebContents(contents);
  if (!win || (win !== popup && !small.has(win.id))) return;
  const [width] = win.getContentSize();
  win.setContentSize(width ?? POPUP_WIDTH, Math.round(Math.min(Math.max(height, 120), 700)));
  if (win === popup) placeByTray(win);
}

/** The top right corner of the screen, where the reminder window goes. */
export function screenArea(): { left: number; top: number; width: number; height: number } {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { left: x, top: y, width, height };
}

/** The reminder window: small, on top of other windows, without taking the keyboard. */
export function createSmallWindow(options: { url: string; width?: number; height?: number; left?: number; top?: number }): number | null {
  if (!isAppUrl(options.url)) return null;
  const win = new BrowserWindow({
    width: options.width ?? 340,
    height: options.height ?? 470,
    x: options.left,
    y: options.top,
    show: false,
    title: 'Code Streak',
    icon,
    resizable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    backgroundColor: '#fbf8f3',
    webPreferences,
  });
  const { id } = win;
  small.set(id, win);
  keepInside(win.webContents);
  win.on('closed', () => small.delete(id));
  void win.loadURL(options.url);
  win.once('ready-to-show', () => win.showInactive());
  return id;
}

export function removeWindow(id: number): void {
  small.get(id)?.destroy();
}

export function notify(
  id: string,
  options: { title: string; message: string; iconUrl?: string; requireInteraction?: boolean },
  clicked: (id: string) => void,
): void {
  if (!Notification.isSupported()) return;
  clearNotification(id);
  const note = new Notification({
    title: options.title,
    body: options.message,
    icon: (options.iconUrl && isAppUrl(options.iconUrl) && appFile(options.iconUrl)) || icon,
    timeoutType: options.requireInteraction ? 'never' : 'default',
  });
  note.on('click', () => clicked(id));
  note.on('close', () => {
    if (shown.get(id) === note) shown.delete(id);
  });
  // Kept in the map so the click still reaches the app later.
  shown.set(id, note);
  note.show();
}

export function clearNotification(id: string): void {
  shown.get(id)?.close();
  shown.delete(id);
}

/** A hidden page that plays the chime, standing in for Chrome's "offscreen" page. */
export const sound = {
  hasDocument: () => Boolean(soundWindow),
  closeDocument: () => soundWindow?.destroy(),
  createDocument(url: string): void {
    if (!isAppUrl(url)) return;
    const win = new BrowserWindow({ show: false, webPreferences: { ...webPreferences, autoplayPolicy: 'no-user-gesture-required' } });
    soundWindow = win;
    win.on('closed', () => {
      if (soundWindow === win) soundWindow = null;
    });
    void win.loadURL(url);
    setTimeout(() => !win.isDestroyed() && win.destroy(), 8000);
  },
};

/**
 * Opens the server's GitHub sign-in in its own window and gives back the
 * address the server sends it to at the end (it starts with `back`). That
 * address is never loaded. The window remembers nothing after it closes.
 */
export function signInWindow(url: string, back: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const guest = session.fromPartition('sign-in');
    const win = new BrowserWindow({
      width: 520,
      height: 740,
      parent: mainWindow ?? undefined,
      title: 'Sign in to Code Streak',
      icon,
      autoHideMenuBar: true,
      webPreferences: { session: guest, contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    let done = false;
    const finish = (target: string): boolean => {
      if (!target.startsWith(back)) return false;
      if (!done) {
        done = true;
        resolve(target);
        setImmediate(() => !win.isDestroyed() && win.destroy());
      }
      return true;
    };
    const stop = (event: { preventDefault: () => void }, target: string) => {
      if (finish(target)) event.preventDefault();
    };
    win.webContents.on('will-redirect', stop);
    win.webContents.on('will-navigate', stop);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('closed', () => {
      void guest.clearStorageData();
      if (!done) reject(new Error('The sign-in window was closed.'));
    });
    win.loadURL(url).catch(() => undefined);
  });
}
