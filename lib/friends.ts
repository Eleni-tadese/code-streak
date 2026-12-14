import { browser } from 'wxt/browser';
import {
  dayKey,
  errorText,
  fetchCodeforces,
  fetchGitHubWork,
  fetchLeetCode,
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

/** Letters, digits, dot, dash and underscore: all that the three sites allow in a username. */
export function validUsername(value: string): boolean {
  return /^[\w.-]{1,40}$/.test(value);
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
  const [lc, cf, gh] = await Promise.allSettled([
    friend.leetcode ? fetchLeetCode(friend.leetcode) : null,
    friend.codeforces ? fetchCodeforces(friend.codeforces, false) : null,
    friend.github ? fetchGitHubWork(friend.github, '') : null,
  ]);

  const today: FriendToday = { errors: {}, checkedAt: Date.now() };
  if (lc.status === 'rejected') today.errors.lc = errorText(lc.reason);
  else if (lc.value) today.lc = lc.value.solved.length;

  if (cf.status === 'rejected') today.errors.cf = errorText(cf.reason);
  else if (cf.value) today.cf = cf.value.solved.length;

  if (gh.status === 'rejected') today.errors.gh = errorText(gh.reason);
  else if (gh.value) today.gh = gh.value.reduce((sum, repo) => sum + repo.count, 0);

  return today;
}

/**
 * Asks the sites what each friend did today, one friend at a time, and stores
 * each answer as it arrives. Friends checked recently are skipped unless `force` is set.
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

    if (friend.codeforces && askedCodeforces) {
      await new Promise((resolve) => setTimeout(resolve, CODEFORCES_GAP_MS));
    }
    rows[friend.id] = await checkFriend(friend);
    askedCodeforces ||= Boolean(friend.codeforces);
    await browser.storage.local.set({ friendsToday: { day: today.day, rows } });
  }

  await browser.storage.local.set({ friendsToday: { day: today.day, rows } });
}
