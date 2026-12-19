import { browser } from 'wxt/browser';
import {
  dayKey,
  errorText,
  fetchCodeforces,
  fetchGitHub,
  fetchGitHubWork,
  fetchLeetCode,
  type Calendar,
  type SiteKey,
} from './core';

/** Someone whose public progress is shown next to the user's own. */
export interface Friend {
  id: string;
  /** What the user calls them. */
  name: string;
  leetcode: string;
  codeforces: string;
  github: string;
}

/** One friend's numbers for today. A site with no username has no number. */
export interface FriendToday {
  lc?: number;
  cf?: number;
  /** Commits today in all their public repos. */
  gh?: number;
  /**
   * The last 7 days, oldest first: true when any site shows activity that day.
   * Missing when a site could not be read, rather than a week that might be wrong.
   */
  week?: boolean[];
  errors: Partial<Record<SiteKey, string>>;
  checkedAt: number;
}

export interface FriendsToday {
  day: string;
  rows: Record<string, FriendToday>;
}

export const MAX_FRIENDS = 10;

/** A friend checked less than this long ago is not asked about again. */
const FRESH_MS = 15 * 60 * 1000;

/** Codeforces allows one request every two seconds. */
const CODEFORCES_GAP_MS = 2100;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Letters, digits, dot, dash and underscore: all that the three sites allow in a username. */
export function validUsername(value: string): boolean {
  return /^[\w.-]{1,40}$/.test(value);
}

/** The last 7 days as YYYY-MM-DD, oldest first, ending today. */
export function lastWeek(now = new Date()): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - (6 - i));
    return dayKey(date);
  });
}

/** For each of the last 7 days, whether any of the calendars shows activity. */
export function activeWeek(calendars: Calendar[], now = new Date()): boolean[] {
  return lastWeek(now).map((day) => calendars.some((calendar) => (calendar[day] ?? 0) > 0));
}

/**
 * Today's Codeforces problems and enough history to cover the last 7 days.
 * Very busy accounts need a second, larger request; if even that is not enough,
 * this fails instead of showing a week with days missing.
 */
async function codeforcesWeek(handle: string) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const since = Math.floor(start.getTime() / 1000);

  let result = await fetchCodeforces(handle, false, 100);
  if (result.oldest >= since) {
    await pause(CODEFORCES_GAP_MS);
    result = await fetchCodeforces(handle, false, 1000);
    if (result.oldest >= since) throw new Error('too many submissions this week to read them all');
  }
  return result;
}

export async function loadFriends(): Promise<{ friends: Friend[]; today: FriendsToday }> {
  const stored = await browser.storage.local.get(['friends', 'friendsToday']);
  const saved = stored.friendsToday as FriendsToday | undefined;
  return {
    friends: (stored.friends as Friend[]) ?? [],
    today: saved?.day === dayKey() ? saved : { day: dayKey(), rows: {} },
  };
}

export async function saveFriends(friends: Friend[]): Promise<void> {
  await browser.storage.local.set({ friends });
}

async function checkFriend(friend: Friend): Promise<FriendToday> {
  const [lc, cf, ghWork, ghCalendar] = await Promise.allSettled([
    friend.leetcode ? fetchLeetCode(friend.leetcode) : null,
    friend.codeforces ? codeforcesWeek(friend.codeforces) : null,
    friend.github ? fetchGitHubWork(friend.github, '') : null,
    friend.github ? fetchGitHub(friend.github) : null,
  ]);

  const today: FriendToday = { errors: {}, checkedAt: Date.now() };
  const calendars: Calendar[] = [];
  let weekKnown = true;

  if (lc.status === 'rejected') {
    today.errors.lc = errorText(lc.reason);
    weekKnown = false;
  } else if (lc.value) {
    today.lc = lc.value.solved.length;
    calendars.push(lc.value.calendar);
  }

  if (cf.status === 'rejected') {
    today.errors.cf = errorText(cf.reason);
    weekKnown = false;
  } else if (cf.value) {
    today.cf = cf.value.solved.length;
    calendars.push(cf.value.recent);
  }

  if (ghWork.status === 'rejected') today.errors.gh = errorText(ghWork.reason);
  else if (ghWork.value) today.gh = ghWork.value.reduce((sum, repo) => sum + repo.count, 0);

  if (ghCalendar.status === 'rejected') {
    today.errors.gh ??= errorText(ghCalendar.reason);
    weekKnown = false;
  } else if (ghCalendar.value) {
    calendars.push(ghCalendar.value);
  }

  if (weekKnown) today.week = activeWeek(calendars);
  return today;
}

/**
 * Asks the sites what each friend did, one friend at a time, and stores each
 * answer as it arrives. Friends checked recently are skipped unless `force` is set.
 */
export async function refreshFriends(force: boolean): Promise<void> {
  const { friends, today } = await loadFriends();

  // Forget numbers of friends who were removed.
  const rows: Record<string, FriendToday> = {};
  for (const friend of friends) {
    const row = today.rows[friend.id];
    if (row) rows[friend.id] = row;
  }

  let askedCodeforces = false;
  for (const friend of friends) {
    const row = rows[friend.id];
    const failed = row && Object.keys(row.errors).length > 0;
    if (!force && row && !failed && Date.now() - row.checkedAt < FRESH_MS) continue;

    if (friend.codeforces && askedCodeforces) await pause(CODEFORCES_GAP_MS);
    rows[friend.id] = await checkFriend(friend);
    askedCodeforces ||= Boolean(friend.codeforces);
    await browser.storage.local.set({ friendsToday: { day: today.day, rows } });
  }

  await browser.storage.local.set({ friendsToday: { day: today.day, rows } });
}

export { activeDays, chaseLine, rankBoard, type Board, type Standing } from './board';
