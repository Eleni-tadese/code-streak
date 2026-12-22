/** A person's usernames and daily goals, as the server stores them. */
export interface User {
  id: string;
  leetcode: string;
  codeforces: string;
  github: string;
  lcGoal: number;
  cfGoal: number;
  ghGoal: number;
  /** Repos left out of the GitHub goal, comma separated. */
  ghExclude: string;
  /** For example "Africa/Addis_Ababa"; "today" starts at midnight there. */
  timeZone: string;
  /** Weekdays with no goal, 0 Sunday to 6 Saturday. */
  restDays: number[];
  /** When the scheduled check last looked at this user, or '' if never. */
  checkedAt: string;
  /** Reminder times, "HH:MM" in the user's time zone. */
  reminderTimes: string[];
  /** The phone's Expo push address, or ''. */
  pushToken: string;
  /** The last reminder sent, "YYYY-MM-DD HH:MM", or ''. */
  lastReminder: string;
  /** The name shown on boards, or '' for the username. */
  boardName: string;
  /** True only when the person turned the global board on. */
  onGlobal: boolean;
  /** The GitHub login reported at the last sign-in, or '' before it was kept. */
  githubLogin: string;
  /** The LeetCode and Codeforces usernames proven to be this person's, or ''. */
  lcProven: string;
  cfProven: string;
  /** The proof under way: 'lc', 'cf' or ''; its code; and when it ends (ISO). */
  proofSite: string;
  proofCode: string;
  proofUntil: string;
  /** The last day, in the person's time zone, on which the whole goal was met. */
  doneDay: string;
  createdAt: string;
  updatedAt: string;
}

/** At most this many reminders a day. */
export const MAX_REMINDERS = 6;

/** Checks a list of reminder times: up to six "HH:MM" values, returned sorted without repeats. */
export function readReminderTimes(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_REMINDERS) return null;
  const times: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item)) return null;
    times.push(item);
  }
  return [...new Set(times)].sort();
}

/** An Expo push address, as expo-notifications gives it. */
export function validPushToken(value: unknown): value is string {
  return typeof value === 'string' && /^Expo(nent)?PushToken\[[\w-]{10,100}\]$/.test(value);
}

export type UserInput = Pick<
  User,
  'leetcode' | 'codeforces' | 'github' | 'lcGoal' | 'cfGoal' | 'ghGoal' | 'ghExclude' | 'timeZone' | 'restDays'
>;

/** Up to six different weekdays (0 to 6), sorted; at least one day must keep a goal. */
export function readRestDays(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length > 6) return null;
  if (!value.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return null;
  const days = [...new Set(value as number[])].sort();
  return days.length === value.length ? days : null;
}

import { validTimeZone } from './time';

/** Letters, digits, dot, dash and underscore: all the three sites allow. Same rule as the extension. */
export function validUsername(value: string): boolean {
  return /^[\w.-]{1,40}$/.test(value);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks a request body and returns clean values, or a list of problems.
 * Nothing is guessed: a wrong value is an error, not silently fixed.
 */
export function readUserInput(body: unknown): { input: UserInput } | { problems: string[] } {
  if (!isObject(body)) return { problems: ['The body must be a JSON object'] };
  const problems: string[] = [];

  const username = (key: 'leetcode' | 'codeforces' | 'github'): string => {
    const value = body[key] ?? '';
    if (typeof value !== 'string') {
      problems.push(`${key} must be text`);
      return '';
    }
    const trimmed = value.trim();
    if (trimmed && !validUsername(trimmed)) {
      problems.push(`${key} can only have letters, digits, dots, dashes and underscores`);
    }
    return trimmed;
  };

  const goal = (key: 'lcGoal' | 'cfGoal' | 'ghGoal', fallback: number): number => {
    const value = body[key] ?? fallback;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20) {
      problems.push(`${key} must be a whole number from 1 to 20`);
      return fallback;
    }
    return value;
  };

  const input: UserInput = {
    leetcode: username('leetcode'),
    codeforces: username('codeforces'),
    github: username('github'),
    lcGoal: goal('lcGoal', 2),
    cfGoal: goal('cfGoal', 1),
    ghGoal: goal('ghGoal', 1),
    ghExclude: '',
    timeZone: 'UTC',
    restDays: [],
  };

  const rest = readRestDays(body.restDays ?? []);
  if (!rest) problems.push('restDays must be up to 6 different weekdays from 0 (Sunday) to 6 (Saturday)');
  else input.restDays = rest;

  const zone = body.timeZone ?? 'UTC';
  if (typeof zone !== 'string' || !validTimeZone(zone)) {
    problems.push('timeZone must be a time zone name, for example Africa/Addis_Ababa');
  } else {
    input.timeZone = zone;
  }

  const exclude = body.ghExclude ?? '';
  if (typeof exclude !== 'string' || exclude.length > 500) {
    problems.push('ghExclude must be text of at most 500 characters');
  } else {
    input.ghExclude = exclude
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
      .join(', ');
  }

  if (!input.leetcode && !input.codeforces && !input.github) {
    problems.push('Give at least one username');
  }
  return problems.length ? { problems } : { input };
}

interface UserRow {
  id: string;
  leetcode: string;
  codeforces: string;
  github: string;
  lc_goal: number;
  cf_goal: number;
  gh_goal: number;
  gh_exclude: string;
  time_zone: string;
  rest_days: string;
  checked_at: string;
  reminder_times: string;
  push_token: string;
  last_reminder: string;
  board_name: string;
  on_global: number;
  github_login: string;
  lc_proven: string;
  cf_proven: string;
  proof_site: string;
  proof_code: string;
  proof_until: string;
  done_day: string;
  created_at: string;
  updated_at: string;
}

function fromRow(row: UserRow): User {
  return {
    id: row.id,
    leetcode: row.leetcode,
    codeforces: row.codeforces,
    github: row.github,
    lcGoal: row.lc_goal,
    cfGoal: row.cf_goal,
    ghGoal: row.gh_goal,
    ghExclude: row.gh_exclude,
    timeZone: row.time_zone,
    restDays: readRestDays(JSON.parse(row.rest_days || '[]')) ?? [],
    checkedAt: row.checked_at,
    reminderTimes: readReminderTimes(JSON.parse(row.reminder_times || '[]')) ?? [],
    pushToken: row.push_token ?? '',
    lastReminder: row.last_reminder ?? '',
    boardName: row.board_name ?? '',
    onGlobal: row.on_global === 1,
    githubLogin: row.github_login ?? '',
    lcProven: row.lc_proven ?? '',
    cfProven: row.cf_proven ?? '',
    proofSite: row.proof_site ?? '',
    proofCode: row.proof_code ?? '',
    proofUntil: row.proof_until ?? '',
    doneDay: row.done_day ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Every query uses bound parameters (?), never text pasted into SQL.

export async function listUsers(db: D1Database): Promise<User[]> {
  const { results } = await db.prepare('SELECT * FROM users ORDER BY created_at').all<UserRow>();
  return results.map(fromRow);
}

export async function getUser(db: D1Database, id: string): Promise<User | null> {
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
  return row ? fromRow(row) : null;
}

export async function createUser(db: D1Database, input: UserInput): Promise<User> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO users (id, leetcode, codeforces, github, lc_goal, cf_goal, gh_goal, gh_exclude, time_zone, rest_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, input.leetcode, input.codeforces, input.github, input.lcGoal, input.cfGoal, input.ghGoal, input.ghExclude, input.timeZone, JSON.stringify(input.restDays))
    .run();
  return (await getUser(db, id))!;
}

export async function updateUser(db: D1Database, id: string, input: UserInput): Promise<User | null> {
  const { meta } = await db
    .prepare(
      `UPDATE users SET leetcode = ?, codeforces = ?, github = ?, lc_goal = ?, cf_goal = ?,
         gh_goal = ?, gh_exclude = ?, time_zone = ?, rest_days = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
    )
    .bind(input.leetcode, input.codeforces, input.github, input.lcGoal, input.cfGoal, input.ghGoal, input.ghExclude, input.timeZone, JSON.stringify(input.restDays), id)
    .run();
  return meta.changes ? getUser(db, id) : null;
}

/** Deletes a person and everything stored about them, in one step. */
export async function deleteUser(db: D1Database, id: string): Promise<boolean> {
  // Progress is removed explicitly too, not only through the table link, so deletion never depends on it.
  const [, , , , users] = await db.batch([
    db.prepare('DELETE FROM progress WHERE user_id = ?').bind(id),
    db.prepare('DELETE FROM kept_days WHERE user_id = ?').bind(id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    db.prepare('DELETE FROM group_members WHERE user_id = ?').bind(id),
    db.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ]);
  return (users?.meta.changes ?? 0) > 0;
}

/** Users not checked since `before`, oldest check first. Never-checked users come first. */
export async function listDueUsers(db: D1Database, limit: number, before: string): Promise<User[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM users WHERE checked_at < ? AND (leetcode <> '' OR codeforces <> '' OR github <> '')
       ORDER BY checked_at LIMIT ?`,
    )
    .bind(before, limit)
    .all<UserRow>();
  return results.map(fromRow);
}

export async function setReminderTimes(db: D1Database, id: string, times: string[]): Promise<void> {
  await db.prepare('UPDATE users SET reminder_times = ? WHERE id = ?').bind(JSON.stringify(times), id).run();
}

/** Saves the phone's push address; '' turns push reminders off. */
export async function setPushToken(db: D1Database, id: string, token: string): Promise<void> {
  await db.prepare('UPDATE users SET push_token = ? WHERE id = ?').bind(token, id).run();
}

export async function setLastReminder(db: D1Database, id: string, slot: string): Promise<void> {
  await db.prepare('UPDATE users SET last_reminder = ? WHERE id = ?').bind(slot, id).run();
}

/** The board name ('' for the username) and whether to be on the global board. */
export async function setBoardSettings(db: D1Database, id: string, boardName: string, onGlobal: boolean): Promise<void> {
  await db.prepare('UPDATE users SET board_name = ?, on_global = ? WHERE id = ?').bind(boardName, onGlobal ? 1 : 0, id).run();
}

/** Users with a phone to remind. */
export async function listPushUsers(db: D1Database): Promise<User[]> {
  const { results } = await db.prepare("SELECT * FROM users WHERE push_token <> '' ORDER BY id").all<UserRow>();
  return results.map(fromRow);
}
