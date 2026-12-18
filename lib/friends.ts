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

/** How the friends board is ordered: today's numbers, or active days this week. */
export type Board = 'today' | 'week';

export interface Standing {
  id: string;
  name: string;
  you: boolean;
  /** Problems and commits today. */
  total: number;
  /** The last 7 days with activity; missing while unknown. */
  week?: boolean[];
}

/** Days with activity in the last 7, or -1 while unknown (those go last). */
export function activeDays(standing: Standing): number {
  return standing.week ? standing.week.filter(Boolean).length : -1;
}

/**
 * Orders the board and gives each row its place. Rows that score the same share
 * a place (1, 2, 2, 4). This week: active days first, then today's total.
 */
export function rankBoard<T extends Standing>(rows: T[], board: Board): (T & { place: number })[] {
  const score = (row: T): [number, number] =>
    board === 'week' ? [activeDays(row), row.total] : [row.total, Math.max(activeDays(row), 0)];
  const sorted = [...rows].sort((a, b) => {
    const [a1, a2] = score(a);
    const [b1, b2] = score(b);
    return b1 - a1 || b2 - a2 || Number(b.you) - Number(a.you);
  });
  return sorted.map((row, i) => {
    let place = i + 1;
    for (let j = i - 1; j >= 0; j--) {
      const [x1, x2] = score(sorted[j]!);
      const [y1, y2] = score(row);
      if (x1 === y1 && x2 === y2) place = j + 1;
      else break;
    }
    return { ...row, place };
  });
}

function nth(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/**
 * One encouraging line about the user's place: who is just ahead and what closes
 * the gap. Never points at anyone behind.
 */
export function chaseLine(ranked: (Standing & { place: number })[], board: Board): string {
  const youAt = ranked.findIndex((row) => row.you);
  const you = ranked[youAt];
  if (!you || ranked.length < 2) return '';
  if (you.place === 1) {
    const shared = ranked.filter((row) => row.place === 1).length;
    if (shared > 1) return `You share 1st place ${board === 'week' ? 'this week' : 'today'}. One more and it is yours.`;
    return board === 'week' ? 'You lead this week. Keep showing up.' : 'You lead today. Nice work.';
  }
  const ahead = ranked.slice(0, youAt).reverse().find((row) => row.place < you.place)!;
  if (board === 'week') {
    const gap = activeDays(ahead) - Math.max(activeDays(you), 0);
    if (gap <= 0) return `You are ${nth(you.place)} this week. Practise today to move up.`;
    const days = `${gap} active day${gap === 1 ? '' : 's'}`;
    return `You are ${nth(you.place)} this week. ${ahead.name} is ${days} ahead. ${
      gap === 1 ? 'One more day of practice this week catches up.' : 'Every day you practise closes the gap.'
    }`;
  }
  const gap = ahead.total - you.total;
  if (gap <= 0) return `You are ${nth(you.place)} today.`;
  return `You are ${nth(you.place)} today. ${gap} more problem${gap === 1 ? '' : 's'} or commit${gap === 1 ? '' : 's'} passes ${ahead.name}.`;
}
