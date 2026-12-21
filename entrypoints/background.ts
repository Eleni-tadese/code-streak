import { browser } from 'wxt/browser';
import { syncAccount } from '@/lib/account';
import { refreshPath } from '@/lib/path-build';
import {
  SITE_KEYS,
  clampMinutes,
  dayKey,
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
import { recapDue, recapEnd, type Recap } from '@/lib/recap';
import { buildAndStoreRecap } from '@/lib/recap-build';
import { MOOD_COLOR, todayMessage, todayView, type Mood } from '@/lib/view';

const TICK = 'tick';
const RETRY = 'retry';
/** Extra reminders in the last hour of the day, while the streak is at stake. */
const LAST_HOUR = 'last-hour';
const LAST_HOUR_MINUTES = 15;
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
    if (alarm.name !== TICK && alarm.name !== LAST_HOUR) return;
    const snapshot = await refreshAndBadge();
    if (!goalOpen(snapshot) || !snapshot.settings.remind) return;
    await alertUser(snapshot, true);
    // In the last hour, remind more often than the usual interval.
    const now = new Date();
    if (now.getHours() === 23 && snapshot.settings.remindMinutes > LAST_HOUR_MINUTES) {
      const minutesLeft = 60 - now.getMinutes();
      if (minutesLeft > LAST_HOUR_MINUTES) {
        await browser.alarms.create(LAST_HOUR, { delayInMinutes: LAST_HOUR_MINUTES });
      }
    }
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    // The popup and dashboard ask for a fresh check, then read the result from storage.
    if (message?.type === 'refresh') void refreshAndBadge();
    if (message?.type === 'test-alert') {
      void refreshAndBadge().then((snapshot) => alertUser(snapshot, true));
    }
    // The dashboard asks for its friends list to be checked; `force` skips the 15 minute rest.
    if (message?.type === 'refresh-friends') void checkFriends(Boolean(message.force));
    // The recap page asks for the latest week to be built (again).
    if (message?.type === 'build-recap') void loadSnapshot().then((snapshot) => makeRecap(snapshot, false));
    // Settings asks for a full sync right after sign-in or a save; answers when it is done.
    if (message?.type === 'sync-account') {
      void loadSnapshot()
        .then((snapshot) => syncAccount({ ...snapshot, today: dayKey() }, Boolean(message.force)))
        .then(sendResponse, () => sendResponse(null));
      return true;
    }
    // The dashboard asks for suggestions, for example after another topic was chosen.
    if (message?.type === 'build-path') void makePath();
    // Lets a page find out whether this background script is as new as the page itself.
    if (message?.type === 'build') sendResponse(__BUILD__);
  });

  // A new reminder interval in Settings takes effect straight away.
  browser.storage.onChanged.addListener((changes) => {
    const before = (changes.settings?.oldValue as Partial<Settings> | undefined)?.remindMinutes;
    const after = (changes.settings?.newValue as Partial<Settings> | undefined)?.remindMinutes;
    if (changes.settings && before !== after) void schedule();
  });

  browser.notifications.onClicked.addListener((id) => void (id === 'recap' ? openRecap() : openWelcome()));
});

async function schedule(): Promise<void> {
  const { settings } = await loadSnapshot();
  await browser.alarms.create(TICK, { periodInMinutes: clampMinutes(settings.remindMinutes) });
}

/** True when today still needs work. Rest days and finished days need no reminders. */
function goalOpen(snapshot: Snapshot): boolean {
  return !['done', 'rest', 'setup'].includes(todayView(snapshot).state);
}

async function openWelcome(): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
}

async function openRecap(): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL('/recap.html') });
}

// The recap reads several pages from the sites, so only one is built at a time.
let recapRun: Promise<void> | null = null;

/**
 * Builds the recap of the week that just ended, once, and announces it. With
 * `announce` off (the recap page asked), it is rebuilt without a notification.
 */
function makeRecap(snapshot: Snapshot, announce: boolean): Promise<void> {
  recapRun ??= (async () => {
    const now = new Date();
    const end = recapEnd(dayKey(now), now.getHours(), snapshot.settings.recapDay);
    const { recap } = await browser.storage.local.get('recap');
    if (announce && ((recap as Recap | undefined)?.end === end || !recapDue(dayKey(now), end))) return;
    await browser.storage.local.set({ recapBuilding: true });
    try {
      const built = await buildAndStoreRecap(snapshot, end);
      if (announce) {
        await notify('recap', 'Your week is ready', `${built.daysMet} of 7 days on goal, ${built.problems.length} problems solved. Open your recap.`);
      }
    } finally {
      await browser.storage.local.remove('recapBuilding');
    }
  })()
    .catch((error) => console.warn('Could not build the recap', error))
    .finally(() => {
      recapRun = null;
    });
  return recapRun;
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
  const view = todayView(snapshot);

  // Firefox builds use the older 'browserAction' name for the toolbar button.
  const action = browser.action ?? browser.browserAction;
  let badge = total ? `${total - open}/${total}` : '';
  if (view.state === 'rest') badge = 'rest';
  if (view.state === 'repair') badge = '!';
  await action.setBadgeText({ text: badge });
  await action.setBadgeBackgroundColor({ color: MOOD_COLOR[view.mood] });
  await setIcon(view.mood);

  await retryIfOffline(snapshot);
  if (done) await celebrateOnce(snapshot);
  else await forgetCelebration();
  // One after the other, so Codeforces is not asked by both at once.
  if (isConfigured(snapshot.settings)) void makeRecap(snapshot, true).then(makePath);
  // Signed in to the server (optional): send what changed, so the phone shows the same streak.
  void syncAccount({ ...snapshot, today: dayKey() }).catch((error) => console.warn('Could not sync', error));
  return snapshot;
}

// "Next to solve" is read by one run at a time. A request during a run (another
// topic was chosen) starts one more run when it ends.
let pathRun: Promise<void> | null = null;
let pathAgain = false;

function makePath(): Promise<void> {
  if (pathRun) {
    pathAgain = true;
    return pathRun;
  }
  pathRun = loadSnapshot()
    .then(({ settings }) => refreshPath(settings))
    .catch((error) => console.warn('Could not find the next problems', error))
    .finally(() => {
      pathRun = null;
      if (pathAgain) {
        pathAgain = false;
        void makePath();
      }
    });
  return pathRun;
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
async function alertUser(snapshot: Snapshot, withWindow: boolean): Promise<void> {
  const { settings } = snapshot;
  // Each reminder of the day uses the next wording, so they do not all say the same thing.
  const { reminderCount } = await browser.storage.local.get('reminderCount');
  const count = (reminderCount as { day?: string; n?: number } | undefined)?.day === dayKey()
    ? ((reminderCount as { n: number }).n ?? 0)
    : 0;
  await browser.storage.local.set({ reminderCount: { day: dayKey(), n: count + 1 } });

  const { title, body } = todayMessage(snapshot, todayView(snapshot), count);
  await notify('reminder', title, body);
  if (settings.sound) await chime();
  if (withWindow && settings.window) await openReminderWindow();
}

/** One "goal complete" notification on the day the goal is first met. */
async function celebrateOnce(snapshot: Snapshot): Promise<void> {
  const { celebratedDay } = await browser.storage.local.get('celebratedDay');
  if (celebratedDay === dayKey()) return;
  await browser.storage.local.set({ celebratedDay: dayKey() });
  await closeReminderWindow();
  await browser.alarms.clear(LAST_HOUR);
  const { title, body } = todayMessage(snapshot, todayView(snapshot), 0);
  await notify('done', title, `${body} No more reminders today.`);
  if (snapshot.settings.sound) await chime();
}

/** If today turns out not to be done after all, the "done" notification can come again later. */
async function forgetCelebration(): Promise<void> {
  const { celebratedDay } = await browser.storage.local.get('celebratedDay');
  if (celebratedDay === dayKey()) await browser.storage.local.remove('celebratedDay');
}

/** The toolbar flame takes the colour of the day. */
async function setIcon(mood: Mood): Promise<void> {
  const action = browser.action ?? browser.browserAction;
  try {
    if (mood === 'ink') {
      await action.setIcon({ path: { 16: '/icon/16.png', 32: '/icon/32.png' } });
    } else {
      await action.setIcon({ path: { 16: `/icon/mood/${mood}-16.png`, 32: `/icon/mood/${mood}-32.png` } });
    }
  } catch (error) {
    console.warn('Could not change the toolbar icon', error);
  }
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
    const height = 470;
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
