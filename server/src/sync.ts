/**
 * What the extension sends when the user signs in from it: the days the goal
 * was met and the days kept alive (freeze, rest, repair), so the phone and the
 * boards show the same streak as the extension. Only day keys and reasons, no counts.
 */
import { addDays, type Keep } from '../../lib/streak';
import { HISTORY_DAYS, listProgress } from './progress';
import { dayIn } from './time';
import { todayView, type TodayView } from './today';
import type { User } from './users';

export const MAX_DAYS = HISTORY_DAYS;

const REASONS: Keep[] = ['freeze', 'rest', 'repair'];

export interface History {
  done: string[];
  kept: Record<string, Keep>;
}

function realDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // "2026-02-31" is not a day: it would come back as March 3rd.
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/**
 * Checks what the extension sent. Days must be real, before `today` (today is
 * checked by the server itself) and within the last MAX_DAYS days.
 */
export function readHistory(body: unknown, today: string): { history: History } | { problem: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { problem: 'The body must be a JSON object' };
  const { done = [], kept = {} } = body as { done?: unknown; kept?: unknown };
  if (!Array.isArray(done) || typeof kept !== 'object' || kept === null || Array.isArray(kept)) {
    return { problem: 'done must be a list of days and kept an object of day: reason' };
  }
  const keptEntries = Object.entries(kept as Record<string, unknown>);
  if (done.length > MAX_DAYS || keptEntries.length > MAX_DAYS) return { problem: `At most ${MAX_DAYS} days each` };

  const oldest = addDays(today, -MAX_DAYS);
  const inRange = (day: unknown): day is string => realDay(day) && day >= oldest && day < today;
  if (!done.every(inRange)) return { problem: `Days must look like 2026-12-01 and be from the last ${MAX_DAYS} days, before today` };
  for (const [day, reason] of keptEntries) {
    if (!inRange(day)) return { problem: `Days must look like 2026-12-01 and be from the last ${MAX_DAYS} days, before today` };
    if (!REASONS.includes(reason as Keep)) return { problem: 'A kept day is kept by a freeze, rest or repair' };
  }
  const doneSet = new Set(done as string[]);
  // A day the goal was met needs no keeping.
  const keptClean = Object.fromEntries(keptEntries.filter(([day]) => !doneSet.has(day))) as Record<string, Keep>;
  return { history: { done: [...doneSet].sort(), kept: keptClean } };
}

/**
 * Saves the extension's days. The extension's history is the record: a day it
 * met is marked met, keeping any counts the server already stored; a new day is
 * stored as met with no counts. Kept days replace the
 * previous kept days in the same range, so a day the extension no longer keeps
 * is removed.
 */
export async function saveHistory(db: D1Database, userId: string, history: History, today: string): Promise<{ done: number; kept: number }> {
  const oldest = addDays(today, -MAX_DAYS);
  const statements: D1PreparedStatement[] = [
    db.prepare('DELETE FROM kept_days WHERE user_id = ? AND day >= ? AND day < ?').bind(userId, oldest, today),
  ];
  for (const day of history.done) {
    statements.push(
      db
        .prepare(
          `INSERT INTO progress (user_id, day, lc, cf, gh, done, errors, checked_at)
           VALUES (?, ?, 0, 0, 0, 1, '{}', 'from the extension')
           ON CONFLICT (user_id, day) DO UPDATE SET done = 1`,
        )
        .bind(userId, day),
    );
  }
  for (const [day, reason] of Object.entries(history.kept)) {
    statements.push(db.prepare('INSERT INTO kept_days (user_id, day, reason) VALUES (?, ?, ?)').bind(userId, day, reason));
  }
  await db.batch(statements);
  return { done: history.done.length, kept: Object.keys(history.kept).length };
}

/** The kept days of one user from `since` on. */
export async function listKept(db: D1Database, userId: string, since: string): Promise<Record<string, Keep>> {
  const { results } = await db
    .prepare('SELECT day, reason FROM kept_days WHERE user_id = ? AND day >= ?')
    .bind(userId, since)
    .all<{ day: string; reason: Keep }>();
  return Object.fromEntries(results.map((row) => [row.day, row.reason]));
}

/** Today's view for a user, with the kept days the extension sent. */
export async function viewOf(db: D1Database, user: User, variant: number, now = new Date()): Promise<TodayView> {
  const since = addDays(dayIn(user.timeZone, now), -HISTORY_DAYS);
  const [days, saved] = await Promise.all([listProgress(db, user.id, since), listKept(db, user.id, since)]);
  return todayView(user, days, variant, now, saved);
}
