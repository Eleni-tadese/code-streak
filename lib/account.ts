/**
 * Optional sign-in to the Code Streak server, so the phone app and the boards
 * show the same streak and settings as the extension. Off unless the user signs
 * in from Settings. See PRIVACY.md, "Signing in from the extension".
 */
import { browser } from 'wxt/browser';
import { addDays, type Keep, type StreakBook } from './streak';
import type { Settings } from './core';

export interface Account {
  /** For example https://code-streak.example.workers.dev */
  server: string;
  token: string;
  /** The GitHub username the server knows the account by. */
  login: string;
  /** What was last sent, so unchanged data is not sent again. */
  sentSettings: string;
  sentHistory: string;
  /** When the last sync finished, in ms since 1970; 0 if never. */
  syncedAt: number;
  /** Why the last sync failed, or ''. */
  problem: string;
}

/** The server accepts this many past days. */
export const HISTORY_DAYS = 400;

/** Only plain http(s) addresses, without a path or trailing slash. */
export function cleanServer(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, '');
  return /^https?:\/\/[\w.-]+(:\d+)?$/.test(trimmed) ? trimmed : null;
}

/** The permission pattern for one server, like https://example.com/* */
export function originPattern(server: string): string {
  return `${new URL(server).origin}/*`;
}

/** The session token at the end of the address the server sends the sign-in window to. */
export function tokenFrom(url: string): string | null {
  return url.match(/#token=([\w-]{40,64})$/)?.[1] ?? null;
}

/** What the server keeps of the settings. Reminders, sound and recap stay in the browser. */
export function settingsPayload(settings: Settings, timeZone: string) {
  return {
    leetcode: settings.leetcode,
    codeforces: settings.codeforces,
    github: settings.github,
    lcGoal: settings.lcGoal,
    cfGoal: settings.cfGoal,
    ghGoal: settings.ghGoal,
    ghExclude: settings.ghExclude,
    restDays: settings.restDays,
    timeZone,
  };
}

/**
 * The goal-met and kept days before today, for the last HISTORY_DAYS days.
 * Today is left out: the server checks today itself.
 */
export function historyPayload(history: Record<string, boolean>, kept: Record<string, Keep>, today: string) {
  const oldest = addDays(today, -HISTORY_DAYS);
  const inRange = (day: string) => day >= oldest && day < today;
  const done = Object.keys(history).filter((day) => history[day] && inRange(day)).sort();
  const keptDays = Object.fromEntries(
    Object.entries(kept)
      .filter(([day]) => inRange(day) && !history[day])
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return { done, kept: keptDays };
}

/** The browser's time zone, like "Africa/Addis_Ababa", or 'UTC' if unknown. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function loadAccount(): Promise<Account | null> {
  const { account } = await browser.storage.local.get('account');
  return (account as Account | undefined) ?? null;
}

async function saveAccount(account: Account): Promise<void> {
  await browser.storage.local.set({ account });
}

/** The server said the session is no longer valid. */
export class SignedOut extends Error {}

export async function call(account: Pick<Account, 'server' | 'token'>, path: string, method: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${account.server}${path}`, {
      method,
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${account.token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error('Could not reach the server.');
  }
  const answer = (await response.json().catch(() => ({}))) as { error?: string; problems?: string[] };
  if (response.status === 401) throw new SignedOut('The server signed you out. Sign in again.');
  if (!response.ok) throw new Error(answer.problems?.join(' ') || answer.error || `The server answered ${response.status}.`);
  return answer;
}

/**
 * Asks for the two optional permissions, opens the GitHub sign-in window, and
 * keeps the session. Must run from a click: the browser asks for permissions only then.
 */
export async function signIn(server: string): Promise<Account> {
  const granted = await browser.permissions.request({ permissions: ['identity'], origins: [originPattern(server)] });
  if (!granted) throw new Error('Sign-in needs the two permissions the browser asked for.');

  // https://<extension id>.chromiumapp.org/ : the browser gives this address back only to this extension.
  const back = browser.identity.getRedirectURL();
  const start = `${server}/auth/github/start?return_to=${encodeURIComponent(back)}`;
  let finalUrl: string | undefined;
  try {
    finalUrl = await browser.identity.launchWebAuthFlow({ url: start, interactive: true });
  } catch {
    throw new Error('Sign-in was closed before it finished, or the server could not be reached.');
  }
  const token = finalUrl ? tokenFrom(finalUrl) : null;
  if (!token) throw new Error('Sign-in did not finish. Try again.');

  const me = (await call({ server, token }, '/me', 'GET')) as { github?: string; leetcode?: string; codeforces?: string };
  const account: Account = {
    server,
    token,
    login: me.github || me.leetcode || me.codeforces || 'your account',
    sentSettings: '',
    sentHistory: '',
    syncedAt: 0,
    problem: '',
  };
  await saveAccount(account);
  return account;
}

/** Ends the session on the server (if it can be reached) and forgets it here, with its permissions. */
export async function signOut(): Promise<void> {
  const account = await loadAccount();
  if (!account) return;
  await call(account, '/me/signout', 'POST').catch(() => undefined);
  await browser.storage.local.remove('account');
  await browser.permissions.remove({ permissions: ['identity'], origins: [originPattern(account.server)] }).catch(() => false);
}

/**
 * Sends the settings and the past goal-met and kept days, each only when it
 * changed since it was last sent (or `force`). Does nothing when signed out.
 */
export async function syncAccount(
  input: { settings: Settings; history: Record<string, boolean>; book: StreakBook; today: string },
  force = false,
): Promise<Account | null> {
  const account = await loadAccount();
  if (!account) return null;
  const settings = settingsPayload(input.settings, browserTimeZone());
  const history = historyPayload(input.history, input.book.kept, input.today);
  const settingsText = JSON.stringify(settings);
  const historyText = JSON.stringify(history);
  const next = { ...account };
  try {
    // The server needs at least one username; until there is one, only the days wait.
    const hasUsername = Boolean(settings.leetcode || settings.codeforces || settings.github);
    if (hasUsername && (force || settingsText !== account.sentSettings)) {
      await call(account, '/me', 'PUT', settings);
      next.sentSettings = settingsText;
    }
    if (force || historyText !== account.sentHistory) {
      await call(account, '/me/history', 'POST', history);
      next.sentHistory = historyText;
    }
    next.syncedAt = Date.now();
    next.problem = '';
  } catch (error) {
    if (error instanceof SignedOut) {
      await browser.storage.local.remove('account');
      await browser.permissions.remove({ permissions: ['identity'], origins: [originPattern(account.server)] }).catch(() => false);
      return null;
    }
    next.problem = (error as Error).message;
  }
  // The user may have signed out while this ran.
  if (await loadAccount()) await saveAccount(next);
  return next;
}
