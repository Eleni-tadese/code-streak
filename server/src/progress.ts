/**
 * The scheduled check: for each user, asks the three sites what happened today
 * and stores the counts. Runs on a timer and can be started by hand locally.
 */
import { codeforcesToday, errorText, gitHubToday, leetCodeToday } from './sites';
import { dayIn } from './time';
import type { User } from './users';

export type Site = 'lc' | 'cf' | 'gh';

export interface DayProgress {
  day: string;
  lc: number;
  cf: number;
  gh: number;
  done: boolean;
  /** Why a site could not be checked; its count is then the last one known. */
  errors: Partial<Record<Site, string>>;
  checkedAt: string;
}

interface ProgressRow {
  day: string;
  lc: number;
  cf: number;
  gh: number;
  done: number;
  errors: string;
  checked_at: string;
}

/**
 * How many users one scheduled run checks. The free plan allows 50 outgoing requests
 * per run. The timer runs every minute, so up to 8 people are checked each minute.
 */
export const USERS_PER_RUN = 8;

/** How many due users are looked at per run, to find USERS_PER_RUN that need a check. */
const CANDIDATES_PER_RUN = USERS_PER_RUN * 5;

/**
 * Someone whose whole goal is already met today is checked at most this often:
 * their day cannot become undone, so only the board numbers get a little older.
 */
const DONE_REST_MS = 2 * 60 * 60 * 1000;

/** Codeforces allows one request every two seconds. */
const CODEFORCES_GAP_MS = 2100;

/** A user is not checked again sooner than this. */
const REST_MS = 10 * 60 * 1000;

/** True when every site with a username has reached its goal. */
export function goalMet(user: User, counts: Pick<DayProgress, Site>): boolean {
  const sites: [string, number, number][] = [
    [user.leetcode, counts.lc, user.lcGoal],
    [user.codeforces, counts.cf, user.cfGoal],
    [user.github, counts.gh, user.ghGoal],
  ];
  const used = sites.filter(([name]) => name);
  return used.length > 0 && used.every(([, count, goal]) => count >= goal);
}

function fromRow(row: ProgressRow): DayProgress {
  return {
    day: row.day,
    lc: row.lc,
    cf: row.cf,
    gh: row.gh,
    done: row.done === 1,
    errors: JSON.parse(row.errors) as DayProgress['errors'],
    checkedAt: row.checked_at,
  };
}

export async function getProgress(db: D1Database, userId: string, day: string): Promise<DayProgress | null> {
  const row = await db
    .prepare('SELECT day, lc, cf, gh, done, errors, checked_at FROM progress WHERE user_id = ? AND day = ?')
    .bind(userId, day)
    .first<ProgressRow>();
  return row ? fromRow(row) : null;
}

/** How many past days are read to work out a streak. */
export const HISTORY_DAYS = 400;

/** The stored days of one user from `since` on, oldest first. */
export async function listProgress(db: D1Database, userId: string, since: string): Promise<DayProgress[]> {
  const { results } = await db
    .prepare('SELECT day, lc, cf, gh, done, errors, checked_at FROM progress WHERE user_id = ? AND day >= ? ORDER BY day')
    .bind(userId, since)
    .all<ProgressRow>();
  return results.map(fromRow);
}

/** Checks one user now and stores today's counts. A site that fails keeps its last known count. */
export async function checkUser(db: D1Database, user: User): Promise<DayProgress> {
  const day = dayIn(user.timeZone);
  const before = await getProgress(db, user.id, day);

  const [lc, cf, gh] = await Promise.allSettled([
    user.leetcode ? leetCodeToday(user.leetcode, user.timeZone) : 0,
    user.codeforces ? codeforcesToday(user.codeforces, user.timeZone) : 0,
    user.github ? gitHubToday(user.github, user.ghExclude, user.timeZone) : 0,
  ]);

  const errors: DayProgress['errors'] = {};
  const pick = (site: Site, result: PromiseSettledResult<number>): number => {
    if (result.status === 'fulfilled') return result.value;
    errors[site] = errorText(result.reason);
    return before?.[site] ?? 0;
  };
  const counts = { lc: pick('lc', lc), cf: pick('cf', cf), gh: pick('gh', gh) };
  const progress: DayProgress = {
    day,
    ...counts,
    done: goalMet(user, counts),
    errors,
    checkedAt: new Date().toISOString(),
  };

  await db.batch([
    db
      .prepare(
        `INSERT INTO progress (user_id, day, lc, cf, gh, done, errors, checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, day) DO UPDATE SET
           lc = excluded.lc, cf = excluded.cf, gh = excluded.gh, done = excluded.done,
           errors = excluded.errors, checked_at = excluded.checked_at`,
      )
      .bind(user.id, day, progress.lc, progress.cf, progress.gh, progress.done ? 1 : 0, JSON.stringify(errors), progress.checkedAt),
    db
      .prepare('UPDATE users SET checked_at = ?, done_day = CASE WHEN ? THEN ? ELSE done_day END WHERE id = ?')
      .bind(progress.checkedAt, progress.done ? 1 : 0, day, user.id),
  ]);
  return progress;
}

/**
 * Of the users due for a check (oldest check first), the ones to check now: people
 * still working on today's goal first in line, people already done only now and then.
 */
export function pickDue(users: User[], now = Date.now()): User[] {
  return users
    .filter((user) => user.doneDay !== dayIn(user.timeZone, new Date(now)) || now - Date.parse(user.checkedAt || '1970-01-01') >= DONE_REST_MS)
    .slice(0, USERS_PER_RUN);
}

/**
 * One scheduled run: checks the users who were checked longest ago, a few at a
 * time, waiting between them so Codeforces is never asked too often.
 */
export async function checkDueUsers(db: D1Database, listDue: (limit: number, before: string) => Promise<User[]>): Promise<number> {
  const due = pickDue(await listDue(CANDIDATES_PER_RUN, new Date(Date.now() - REST_MS).toISOString()));
  for (const [i, user] of due.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, CODEFORCES_GAP_MS));
    try {
      await checkUser(db, user);
    } catch (error) {
      console.error(`Could not check user ${user.id}`, error);
    }
  }
  return due.length;
}
