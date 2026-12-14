import { browser } from 'wxt/browser';
import {
  SITE_KEYS,
  clampMinutes,
  dayKey,
  describeLeft,
  goals,
  hasConnectionError,
  isConfigured,
  isDone,
  loadSnapshot,
  refresh,
  remaining,
  type Settings,
  type Snapshot,
} from '@/lib/core';
import { refreshFriends } from '@/lib/friends';

const TICK = 'tick';
const RETRY = 'retry';
/** How many times in a row a check is repeated after a site could not be reached. */
const MAX_RETRIES = 5;

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async ({ reason }) => {
    await schedule();
    if (reason === 'install') await openWelcome();
  });

  // Browser just opened: if today's goal is still open, show the dashboard and alert.
  browser.runtime.onStartup.addListener(async () => {
    await schedule();
    const snapshot = await refreshAndBadge();
    if (!goalOpen(snapshot)) return;
    await openWelcome();
    if (snapshot.settings.remind) await alertUser(snapshot, false);
  });

  // Then again at the interval chosen in Settings, until the goal is met.
  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === RETRY) return void (await refreshAndBadge());
    if (alarm.name !== TICK) return;
    const snapshot = await refreshAndBadge();
    if (goalOpen(snapshot) && snapshot.settings.remind) await alertUser(snapshot, true);
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    // The popup and dashboard ask for a fresh check, then read the result from storage.
    if (message?.type === 'refresh') void refreshAndBadge();
    if (message?.type === 'test-alert') {
      void refreshAndBadge().then((snapshot) => alertUser(snapshot, true));
    }
    // The dashboard asks for its friends list to be checked; `force` skips the 15 minute rest.
    if (message?.type === 'refresh-friends') void checkFriends(Boolean(message.force));
    // Lets a page find out whether this background script is as new as the page itself.
    if (message?.type === 'build') sendResponse(__BUILD__);
  });

  // A new reminder interval in Settings takes effect straight away.
  browser.storage.onChanged.addListener((changes) => {
    const before = (changes.settings?.oldValue as Partial<Settings> | undefined)?.remindMinutes;
    const after = (changes.settings?.newValue as Partial<Settings> | undefined)?.remindMinutes;
    if (changes.settings && before !== after) void schedule();
  });

  browser.notifications.onClicked.addListener(() => void openWelcome());
});

async function schedule(): Promise<void> {
  const { settings } = await loadSnapshot();
  await browser.alarms.create(TICK, { periodInMinutes: clampMinutes(settings.remindMinutes) });
}

function goalOpen({ settings, progress }: Snapshot): boolean {
  return isConfigured(settings) && !isDone(progress, settings);
}

async function openWelcome(): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
}

// Several pages can ask for a check at the same moment. They all share one run,
// so two runs never overwrite each other's results or trip a site's rate limit.
let running: Promise<Snapshot> | null = null;

function refreshAndBadge(): Promise<Snapshot> {
  running ??= checkNow().finally(() => {
    running = null;
  });
  return running;
}

// Friends are checked by one run at a time. A request that arrives during a run
// (for example a friend was just added) starts one more run when it ends.
let friendsRun: Promise<void> | null = null;
let friendsAgain = false;

function checkFriends(force: boolean): Promise<void> {
  if (friendsRun) {
    friendsAgain = true;
    return friendsRun;
  }
  friendsRun = refreshFriends(force)
    .catch((error) => console.warn('Could not check friends', error))
    .finally(() => {
      friendsRun = null;
      if (friendsAgain) {
        friendsAgain = false;
        void checkFriends(false);
      }
    });
  return friendsRun;
}

async function checkNow(): Promise<Snapshot> {
  const snapshot = await refresh();
  const { settings, progress } = snapshot;
  const goal = goals(settings);
  const left = remaining(progress, settings);
  const total = SITE_KEYS.reduce((sum, key) => sum + goal[key], 0);
  const open = SITE_KEYS.reduce((sum, key) => sum + left[key], 0);
  const done = isDone(progress, settings);

  // Firefox builds use the older 'browserAction' name for the toolbar button.
  const action = browser.action ?? browser.browserAction;
  await action.setBadgeText({ text: total ? `${total - open}/${total}` : '' });
  await action.setBadgeBackgroundColor({ color: done ? '#2cbb5d' : '#ffa116' });

  await retryIfOffline(snapshot);
  if (done) await celebrateOnce(snapshot);
  return snapshot;
}

/**
 * The network is often not ready when the browser has just started. If a site
 * could not be reached, check again in a minute, a few times, instead of
 * leaving the error on screen until the next reminder.
 */
async function retryIfOffline({ progress }: Snapshot): Promise<void> {
  if (!hasConnectionError(progress)) {
    await browser.storage.local.remove('retries');
    await browser.alarms.clear(RETRY);
    return;
  }
  const { retries } = await browser.storage.local.get('retries');
  const used = typeof retries === 'number' ? retries : 0;
  if (used >= MAX_RETRIES) return;
  await browser.storage.local.set({ retries: used + 1 });
  await browser.alarms.create(RETRY, { delayInMinutes: 1 });
}

/**
 * Tells the user what is left today: a system notification, a chime, and
 * (when `withWindow` is set and enabled in Settings) a small window in front.
 */
async function alertUser({ settings, progress }: Snapshot, withWindow: boolean): Promise<void> {
  const left = describeLeft(progress, settings);
  await notify(
    'reminder',
    left ? 'Your streak is waiting' : 'Reminder test',
    left
      ? `Still open today: ${left}. One small step is enough to get moving.`
      : 'This is how a reminder looks and sounds. Today is already done.',
  );
  if (settings.sound) await chime();
  if (withWindow && settings.window) await openReminderWindow();
}

/** One "goal complete" notification on the day the goal is first met. */
async function celebrateOnce({ settings }: Snapshot): Promise<void> {
  const { celebratedDay } = await browser.storage.local.get('celebratedDay');
  if (celebratedDay === dayKey()) return;
  await browser.storage.local.set({ celebratedDay: dayKey() });
  await closeReminderWindow();
  await notify('done', 'Goal complete', 'You showed up today. No more reminders until tomorrow.');
  if (settings.sound) await chime();
}

async function notify(id: string, title: string, message: string): Promise<void> {
  try {
    // Clearing first makes the same notification pop up again instead of updating silently.
    await browser.notifications.clear(id);
    await browser.notifications.create(id, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon/128.png'),
      title,
      message,
      // Chrome only: keep it on screen until it is clicked or dismissed.
      ...(import.meta.env.FIREFOX ? {} : { requireInteraction: true, priority: 2 }),
    });
  } catch (error) {
    console.warn('Could not show the notification', error);
  }
}

/**
 * A small window that opens in front of the browser, so the reminder is seen
 * even when system notifications are muted. Only one is open at a time.
 */
async function openReminderWindow(): Promise<void> {
  try {
    await closeReminderWindow();
    const width = 340;
    const height = 430;
    const position: { left?: number; top?: number } = {};
    const current = await browser.windows.getLastFocused().catch(() => null);
    if (current?.left != null && current.top != null && current.width) {
      position.left = Math.max(current.left + current.width - width - 24, 0);
      position.top = Math.max(current.top + 80, 0);
    }
    const created = await browser.windows.create({
      url: browser.runtime.getURL('/reminder.html'),
      type: 'popup',
      width,
      height,
      ...position,
    });
    await browser.storage.local.set({ reminderWindowId: created?.id ?? null });
  } catch (error) {
    console.warn('Could not open the reminder window', error);
  }
}

async function closeReminderWindow(): Promise<void> {
  const { reminderWindowId } = await browser.storage.local.get('reminderWindowId');
  if (typeof reminderWindowId !== 'number') return;
  await browser.windows.remove(reminderWindowId).catch(() => {});
  await browser.storage.local.remove('reminderWindowId');
}

/**
 * Plays the reminder sound. A Chrome service worker cannot play audio itself,
 * so it opens a hidden "offscreen" page that does. Firefox can play it directly.
 */
async function chime(): Promise<void> {
  try {
    if (browser.offscreen) {
      if (await browser.offscreen.hasDocument()) await browser.offscreen.closeDocument();
      await browser.offscreen.createDocument({
        url: browser.runtime.getURL('/offscreen.html'),
        reasons: [browser.offscreen.Reason.AUDIO_PLAYBACK],
        justification: 'Play the reminder chime',
      });
    } else if (typeof Audio !== 'undefined') {
      await new Audio(browser.runtime.getURL('/chime.wav')).play();
    }
  } catch (error) {
    console.warn('Could not play the reminder sound', error);
  }
}
