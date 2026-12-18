import { browser } from 'wxt/browser';
import { DEFAULT_SETTINGS, clampMinutes, dayKey, type Settings } from './core';
import { MAX_FRIENDS, validUsername, type Friend } from './friends';
import { isTone } from './messages';
import { isRecapDay } from './recap';
import { MAX_FREEZES, emptyBook, type Keep, type StreakBook } from './streak';

/** What a backup file holds. Activity calendars are left out: they are read again from the sites. */
export interface Backup {
  app: 'code-streak';
  version: 1;
  savedAt: string;
  settings: Settings;
  /** Days on which the full goal was met. */
  history: Record<string, boolean>;
  friends: Friend[];
  /** Freezes, kept days and best streak. Missing in backups made before streak protection. */
  book: StreakBook;
}

const NOT_A_BACKUP = 'This file is not a Code Streak backup';

export async function makeBackup(): Promise<Backup> {
  const stored = await browser.storage.local.get(['settings', 'history', 'friends', 'streakBook']);
  return {
    app: 'code-streak',
    version: 1,
    savedAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...(stored.settings as Partial<Settings>) },
    history: (stored.history as Record<string, boolean>) ?? {},
    friends: (stored.friends as Friend[]) ?? [],
    book: { ...emptyBook(), ...(stored.streakBook as Partial<StreakBook>) },
  };
}

export function backupFileName(): string {
  return `code-streak-backup-${dayKey()}.json`;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const username = (value: unknown): string =>
  typeof value === 'string' && (value === '' || validUsername(value)) ? value : '';

const goal = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(20, Math.max(1, Math.round(value))) : fallback;

const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/**
 * Reads a backup file. Every value is checked, because the file could have been
 * edited by hand; a file that is not a backup at all is refused.
 */
export function readBackup(text: string): Omit<Backup, 'savedAt'> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (!isObject(data) || data.app !== 'code-streak') throw new Error(NOT_A_BACKUP);
  if (data.version !== 1) throw new Error('This backup was made by a newer Code Streak');

  const s = isObject(data.settings) ? data.settings : {};
  const settings: Settings = {
    leetcode: username(s.leetcode),
    codeforces: username(s.codeforces),
    github: username(s.github),
    lcGoal: goal(s.lcGoal, DEFAULT_SETTINGS.lcGoal),
    cfGoal: goal(s.cfGoal, DEFAULT_SETTINGS.cfGoal),
    ghGoal: goal(s.ghGoal, DEFAULT_SETTINGS.ghGoal),
    ghExclude:
      typeof s.ghExclude === 'string' ? s.ghExclude.slice(0, 500) : DEFAULT_SETTINGS.ghExclude,
    remind: flag(s.remind, DEFAULT_SETTINGS.remind),
    remindMinutes: clampMinutes(Number(s.remindMinutes)),
    sound: flag(s.sound, DEFAULT_SETTINGS.sound),
    window: flag(s.window, DEFAULT_SETTINGS.window),
    tone: isTone(s.tone) ? s.tone : DEFAULT_SETTINGS.tone,
    recapDay: isRecapDay(s.recapDay) ? s.recapDay : DEFAULT_SETTINGS.recapDay,
    restDays: Array.isArray(s.restDays)
      ? [...new Set(s.restDays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
      : [],
  };

  const history: Record<string, boolean> = {};
  if (isObject(data.history)) {
    for (const [day, met] of Object.entries(data.history)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && met === true) history[day] = true;
    }
  }

  const friends: Friend[] = [];
  if (Array.isArray(data.friends)) {
    for (const item of data.friends) {
      if (!isObject(item) || typeof item.name !== 'string' || !item.name.trim()) continue;
      const friend: Friend = {
        id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
        name: item.name.trim().slice(0, 60),
        leetcode: username(item.leetcode),
        codeforces: username(item.codeforces),
        github: username(item.github),
      };
      if (friend.leetcode || friend.codeforces || friend.github) friends.push(friend);
    }
  }

  const book = emptyBook();
  const b = isObject(data.book) ? data.book : {};
  const count = (value: unknown, max: number) =>
    typeof value === 'number' && Number.isInteger(value) ? Math.min(max, Math.max(0, value)) : 0;
  book.freezes = count(b.freezes, MAX_FREEZES);
  book.earnedAt = count(b.earnedAt, 100_000);
  book.best = count(b.best, 100_000);
  if (isObject(b.kept)) {
    for (const [day, why] of Object.entries(b.kept)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && (why === 'freeze' || why === 'rest' || why === 'repair')) {
        book.kept[day] = why as Keep;
      }
    }
  }

  return {
    app: 'code-streak',
    version: 1,
    settings,
    history,
    friends: friends.slice(0, MAX_FRIENDS),
    book,
  };
}

/**
 * Restores a backup. Settings and friends are replaced; goal-met days are added
 * to the ones already here, so restoring never loses a day.
 */
export async function restoreBackup(backup: Omit<Backup, 'savedAt'>): Promise<number> {
  const stored = await browser.storage.local.get(['history', 'streakBook']);
  const history = { ...((stored.history as Record<string, boolean>) ?? {}), ...backup.history };
  // Like goal-met days, kept days are added to the ones here, and the larger counts win.
  const here = { ...emptyBook(), ...(stored.streakBook as Partial<StreakBook>) };
  const streakBook: StreakBook = {
    ...here,
    kept: { ...here.kept, ...backup.book.kept },
    freezes: Math.max(here.freezes, backup.book.freezes),
    earnedAt: Math.max(here.earnedAt, backup.book.earnedAt),
    best: Math.max(here.best, backup.book.best),
  };
  await browser.storage.local.set({
    settings: backup.settings,
    history,
    friends: backup.friends,
    streakBook,
  });
  await browser.storage.local.remove('friendsToday');
  return Object.keys(backup.history).length;
}
