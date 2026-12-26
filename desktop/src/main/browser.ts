/**
 * The laptop app's stand-in for the browser's extension API, for the code that
 * runs in the main part (entrypoints/background.ts and lib/). It offers only
 * what that code uses. The build swaps 'wxt/browser' for this file.
 */
import { app, powerMonitor } from 'electron';
import {
  appUrl,
  clearNotification,
  createSmallWindow,
  isAppUrl,
  notify,
  openExternal,
  openPage,
  removeWindow,
  screenArea,
  setTrayIcon,
  setTrayText,
  sound,
} from './shell';
import { Store, type Changes } from './store';
import { join } from 'node:path';

type Listener<Args extends unknown[]> = (...args: Args) => unknown;

/** An event like browser.alarms.onAlarm: listeners are added, and `emit` calls them. */
export class Event<Args extends unknown[]> {
  readonly listeners = new Set<Listener<Args>>();
  addListener = (listener: Listener<Args>) => void this.listeners.add(listener);
  removeListener = (listener: Listener<Args>) => void this.listeners.delete(listener);
  hasListener = (listener: Listener<Args>) => this.listeners.has(listener);
  emit(...args: Args): void {
    for (const listener of [...this.listeners]) {
      try {
        void Promise.resolve(listener(...args)).catch((error) => console.warn(error));
      } catch (error) {
        console.warn(error);
      }
    }
  }
}

// Set before the app starts, so the data folder has the app's name in development too.
app.setName('Code Streak');
export const store = new Store(join(app.getPath('userData'), 'storage.json'));

const storageChanged = new Event<[Changes, string]>();
const localChanged = new Event<[Changes]>();
store.onChanged((changes) => {
  storageChanged.emit(changes, 'local');
  localChanged.emit(changes);
});

// Alarms. A check every few seconds compares the clock with each alarm's time,
// so alarms that came due while the laptop slept ring when it wakes.
interface Alarm {
  name: string;
  scheduledTime: number;
  periodInMinutes?: number;
}
const alarms = new Map<string, Alarm>();
const onAlarm = new Event<[Alarm]>();

function ringDue(): void {
  const now = Date.now();
  for (const alarm of [...alarms.values()]) {
    if (alarm.scheduledTime > now) continue;
    if (alarm.periodInMinutes) alarm.scheduledTime = now + alarm.periodInMinutes * 60_000;
    else alarms.delete(alarm.name);
    onAlarm.emit({ ...alarm });
  }
}

export function startAlarms(): void {
  setInterval(ringDue, 10_000);
  powerMonitor.on('resume', ringDue);
  powerMonitor.on('unlock-screen', ringDue);
}

// Messages from the pages to the background code (runtime.sendMessage).
type Reply = (value?: unknown) => void;
const onMessage = new Event<[unknown, object, Reply]>();

/** Hands a page's message to the background code and waits for its answer, if it gives one. */
export function deliver(message: unknown): Promise<unknown> {
  return new Promise((resolve) => {
    let answered = false;
    let later = false;
    const reply: Reply = (value) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    for (const listener of [...onMessage.listeners]) {
      try {
        if (listener(message, {}, reply) === true) later = true;
      } catch (error) {
        console.warn(error);
      }
    }
    if (!later) reply(undefined);
  });
}

const onInstalled = new Event<[{ reason: string }]>();
const onStartup = new Event<[]>();
const notificationClicked = new Event<[string]>();

/** Called once when the app has started, the way a browser tells an extension. */
export function announceStart(): void {
  const version = app.getVersion();
  const { appVersion } = store.get('appVersion');
  if (appVersion !== version) {
    store.set({ appVersion: version });
    onInstalled.emit({ reason: appVersion ? 'update' : 'install' });
  } else {
    onStartup.emit();
  }
}

/** Opens one of the app's own pages in the dashboard window, or a web address in the user's browser. */
export function openUrl(url: string): void {
  if (isAppUrl(url)) openPage(new URL(url).pathname);
  else openExternal(url);
}

const done = <T>(value?: T) => Promise.resolve(value as T);

// The toolbar button of the extension is the tray icon here.
const action = {
  setBadgeText: ({ text }: { text: string }) => done(setTrayText(text)),
  setBadgeBackgroundColor: () => done(),
  setIcon: ({ path }: { path: Record<number, string> }) => done(setTrayIcon(path[32] ?? path[16] ?? '/icon/32.png')),
};

export const browser = {
  runtime: {
    onInstalled,
    onStartup,
    onMessage,
    getURL: appUrl,
    sendMessage: deliver,
  },
  storage: {
    onChanged: storageChanged,
    local: {
      get: (keys?: Parameters<Store['get']>[0]) => done(store.get(keys)),
      set: (items: Record<string, unknown>) => done(store.set(items)),
      remove: (keys: string | string[]) => done(store.remove(keys)),
      onChanged: localChanged,
    },
  },
  alarms: {
    onAlarm,
    create(name: string, info: { when?: number; delayInMinutes?: number; periodInMinutes?: number }) {
      const minutes = info.delayInMinutes ?? info.periodInMinutes ?? 0;
      alarms.set(name, {
        name,
        scheduledTime: info.when ?? Date.now() + minutes * 60_000,
        periodInMinutes: info.periodInMinutes,
      });
      return done();
    },
    clear: (name: string) => done(alarms.delete(name)),
  },
  notifications: {
    onClicked: notificationClicked,
    create(id: string, options: Parameters<typeof notify>[1]) {
      notify(id, options, (clicked) => notificationClicked.emit(clicked));
      return done(id);
    },
    clear: (id: string) => done(clearNotification(id)),
  },
  tabs: {
    create: ({ url }: { url: string }) => done(openUrl(url)),
  },
  windows: {
    getLastFocused: () => done(screenArea()),
    create: (options: Parameters<typeof createSmallWindow>[0]) => done({ id: createSmallWindow(options) }),
    remove: (id: number) => done(removeWindow(id)),
  },
  action,
  browserAction: action,
  offscreen: {
    Reason: { AUDIO_PLAYBACK: 'AUDIO_PLAYBACK' },
    hasDocument: () => done(sound.hasDocument()),
    closeDocument: () => done(sound.closeDocument()),
    createDocument: ({ url }: { url: string }) => done(sound.createDocument(url)),
  },
  // Nothing to ask: the laptop app has no optional permissions.
  permissions: {
    request: () => done(true),
    remove: () => done(true),
  },
};
