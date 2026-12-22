/**
 * Rate limits kept in D1, so they are exact and work on the free plan.
 * A fixed window per key: the count starts again when a new window begins.
 */
import { sha256 } from './auth';

export interface Rule {
  /** How many requests one key may make in one window. */
  max: number;
  /** Window length in seconds. */
  seconds: number;
}

const MINUTES_10 = 600;
const DAY = 86_400;

/** Every limit in one place. "ip" rules count a network address, the others an account. */
export const RULES = {
  /** Any request at all, per address. High, because phones on mobile networks share addresses. */
  any: { max: 600, seconds: MINUTES_10 },
  /** Starting and finishing a GitHub sign-in each count, per address: 10 sign-ins. */
  signIn: { max: 20, seconds: MINUTES_10 },
  /** A request with a missing or unknown session, per address. */
  badSession: { max: 30, seconds: MINUTES_10 },
  /** Joining a group, per account: keeps invite codes from being guessed. */
  join: { max: 10, seconds: MINUTES_10 },
  createGroup: { max: 5, seconds: DAY },
  newCode: { max: 10, seconds: DAY },
  saveSettings: { max: 30, seconds: MINUTES_10 },
  push: { max: 10, seconds: MINUTES_10 },
  /** The extension sending its goal-met and kept days, per account. */
  history: { max: 20, seconds: DAY },
  /** New proof codes, per account. */
  proofStart: { max: 10, seconds: DAY },
  /** Each check reads a site once, per account. */
  proofCheck: { max: 20, seconds: MINUTES_10 },
} satisfies Record<string, Rule>;

export type RuleName = keyof typeof RULES;

export interface Verdict {
  allowed: boolean;
  /** Seconds until the window ends. */
  retryAfter: number;
}

/** Counts one request for `key` and says whether it is within the rule. */
export async function hit(db: D1Database, key: string, rule: Rule, now = Date.now()): Promise<Verdict> {
  const seconds = Math.floor(now / 1000);
  const windowStart = seconds - (seconds % rule.seconds);
  // One statement, so two requests at the same moment cannot both read the old count.
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, window_end, count) VALUES (?, ?, ?, 1)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
         window_start = excluded.window_start,
         window_end = excluded.window_end
       RETURNING count`,
    )
    .bind(key, windowStart, windowStart + rule.seconds)
    .first<{ count: number }>();
  return { allowed: (row?.count ?? 1) <= rule.max, retryAfter: windowStart + rule.seconds - seconds };
}

/** Checks one named rule for an address hash or an account id. */
export function limit(db: D1Database, name: RuleName, who: string, now = Date.now()): Promise<Verdict> {
  return hit(db, `${name}:${who}`, RULES[name], now);
}

/**
 * The request's network address as a keyed hash. Without the secret key, the
 * hash of an IPv4 address could be found by trying them all, so the key matters.
 */
export async function addressKey(request: Request, secret: string | undefined): Promise<string> {
  const address = request.headers.get('CF-Connecting-IP') ?? 'local';
  return (await sha256(`${secret || 'local-development-only'}:${address}`)).slice(0, 32);
}

/** Deletes the counts of windows that have ended. */
export async function forgetOldCounts(db: D1Database, now = Date.now()): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE window_end <= ?').bind(Math.floor(now / 1000)).run();
}

/** "a minute", "5 minutes", "3 hours": how long to wait. */
export function waitText(seconds: number): string {
  if (seconds < 90) return 'a minute';
  if (seconds < 90 * 60) return `${Math.ceil(seconds / 60)} minutes`;
  return `${Math.ceil(seconds / 3600)} hours`;
}
