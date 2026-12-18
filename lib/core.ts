import { browser } from 'wxt/browser';
import {
  parseGitHubCalendar,
  parseGitHubWork,
  type Calendar,
  type RepoWork,
} from './parse';

import { isTone, type Tone } from './messages';
import { isRecapDay, type RecapDay } from './recap';
import {
  addDays,
  currentStreak,
  earn,
  emptyBook,
  plan,
  repairable,
  repairMet,
  settle,
  type Keep,
  type StreakBook,
} from './streak';

export * from './parse';
export type { StreakBook } from './streak';

export type SiteKey = 'lc' | 'cf' | 'gh';

export const SITE_KEYS: SiteKey[] = ['lc', 'cf', 'gh'];

export const SITE_NAMES: Record<SiteKey, string> = {
  lc: 'LeetCode',
  cf: 'Codeforces',
  gh: 'GitHub',
};

export interface Settings {
  leetcode: string;
  codeforces: string;
  github: string;
  lcGoal: number;
  cfGoal: number;
  /** Commits per day, in repos that count. */
  ghGoal: number;
  /** Repos left out of the GitHub goal, comma separated (for example a solutions repo). */
  ghExclude: string;
  /** Alert repeatedly while today's goal is open. */
  remind: boolean;
  /** Minutes between alerts. */
  remindMinutes: number;
  /** Play a chime with each alert. */
  sound: boolean;
  /** Also open a small reminder window in front of the browser. */
  window: boolean;
  /** How reminders and the dashboard speak. */
  tone: Tone;
  /** Weekdays with no goal (0 Sunday to 6 Saturday); they never break the streak. */
  restDays: number[];
  /** The day the weekly recap opens: Sunday (0) or Friday (5). */
  recapDay: RecapDay;
}

export interface Solved {
  id: string;
  title: string;
  url: string;
  /** When it was first accepted today, in seconds since 1970. */
  time?: number;
}

export interface Progress {
  day: string;
  lc: Solved[];
  cf: Solved[];
  /** Commits today, in repos that count. */
  gh: number;
  ghRepos: RepoWork[];
  lcError?: string;
  cfError?: string;
  ghError?: string;
  checkedAt: number;
  /** A comeback day after a break: one problem on any site is enough. */
  comeback?: boolean;
}

/** About a year of daily activity on each site, for the consistency map. */
export interface Activity {
  lc: Calendar;
  cf: Calendar;
  gh: Calendar;
  /** The day the full Codeforces history was last downloaded. */
  cfDay: string;
}

export interface Snapshot {
  settings: Settings;
  progress: Progress;
  /** Days on which the full goal was met, keyed by YYYY-MM-DD. */
  history: Record<string, boolean>;
  activity: Activity;
  /** Freezes, rest and repaired days, best streak. */
  book: StreakBook;
}

export const DEFAULT_SETTINGS: Settings = {
  leetcode: '',
  codeforces: '',
  github: '',
  lcGoal: 2,
  cfGoal: 1,
  ghGoal: 1,
  ghExclude: '',
  remind: true,
  remindMinutes: 30,
  sound: true,
  window: true,
  tone: 'direct',
  restDays: [],
  recapDay: 0,
};

/** Problems solved on each of the last days, for the weekly recap. */
export type Journal = Record<string, { lc: Solved[]; cf: Solved[] }>;

/** How many days of solved problems are kept for the recap. */
export const JOURNAL_DAYS = 14;

/** Adds today's solved problems to the journal and forgets days older than JOURNAL_DAYS. */
export function addToJournal(journal: Journal, progress: Progress): Journal {
  const oldest = addDays(progress.day, -(JOURNAL_DAYS - 1));
  const kept: Journal = {};
  for (const [day, entry] of Object.entries(journal)) if (day >= oldest && day < progress.day) kept[day] = entry;
  const strip = ({ id, title, url, time }: Solved): Solved => ({ id, title, url, time });
  kept[progress.day] = { lc: progress.lc.map(strip), cf: progress.cf.map(strip) };
  return kept;
}

/** Shown when a site could not be reached at all, for example just after the PC wakes up. */
export const NO_CONNECTION = 'no connection to the site. Check your internet or VPN';

/** True when a site could not be reached on the last check. */
export function hasConnectionError(progress: Progress): boolean {
  return [progress.lcError, progress.cfError, progress.ghError].includes(NO_CONNECTION);
}

/** A failed check as words for the user. A request that never reached the site fails with a TypeError. */
export function errorText(reason: unknown): string {
  return reason instanceof TypeError ? NO_CONNECTION : String((reason as Error)?.message ?? reason);
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function startOfTodaySeconds(): number {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return Math.floor(start.getTime() / 1000);
}

function emptyProgress(): Progress {
  return { day: dayKey(), lc: [], cf: [], gh: 0, ghRepos: [], checkedAt: 0 };
}

function emptyActivity(): Activity {
  return { lc: {}, cf: {}, gh: {}, cfDay: '' };
}

/** Keeps the reminder gap between 5 minutes and 4 hours. */
export function clampMinutes(value: number): number {
  return Math.min(240, Math.max(5, Math.round(value) || 30));
}

export function usernames(settings: Settings): Record<SiteKey, string> {
  return { lc: settings.leetcode, cf: settings.codeforces, gh: settings.github };
}

export function isConfigured(settings: Settings): boolean {
  return SITE_KEYS.some((key) => usernames(settings)[key]);
}

/** A site with no username is left out of the goal. */
export function goals(settings: Settings): Record<SiteKey, number> {
  return {
    lc: settings.leetcode ? settings.lcGoal : 0,
    cf: settings.codeforces ? settings.cfGoal : 0,
    gh: settings.github ? settings.ghGoal : 0,
  };
}

export function counts(progress: Progress): Record<SiteKey, number> {
  return { lc: progress.lc.length, cf: progress.cf.length, gh: progress.gh };
}

/** How much of each site's goal is still open today. */
export function remaining(progress: Progress, settings: Settings): Record<SiteKey, number> {
  const goal = goals(settings);
  const count = counts(progress);
  return {
    lc: Math.max(goal.lc - count.lc, 0),
    cf: Math.max(goal.cf - count.cf, 0),
    gh: Math.max(goal.gh - count.gh, 0),
  };
}

/** What is still open, as words: "2 LeetCode, 1 Codeforces and 1 GitHub". */
export function describeLeft(progress: Progress, settings: Settings): string {
  if (progress.comeback) return isDone(progress, settings) ? '' : '1 problem on any site';
  const left = remaining(progress, settings);
  const parts = SITE_KEYS.filter((key) => left[key] > 0).map(
    (key) => `${left[key]} ${SITE_NAMES[key]}`,
  );
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function isDone(progress: Progress, settings: Settings): boolean {
  // On a comeback day, one problem or commit on any site is enough.
  if (progress.comeback) {
    const goal = goals(settings);
    const count = counts(progress);
    return isConfigured(settings) && SITE_KEYS.some((key) => goal[key] > 0 && count[key] > 0);
  }
  const left = remaining(progress, settings);
  return isConfigured(settings) && SITE_KEYS.every((key) => left[key] === 0);
}

/**
 * Goal-met days in a row, ending today if today is done, otherwise yesterday.
 * Days kept by a freeze, a rest day or a repair bridge the gap without counting.
 */
export function streak(history: Record<string, boolean>, kept: Record<string, Keep> = {}): number {
  return currentStreak(dayKey(), history, kept);
}

/** Today's accepted problems plus two years of daily submission counts. */
export async function fetchLeetCode(
  username: string,
): Promise<{ solved: Solved[]; calendar: Calendar }> {
  const year = new Date().getFullYear();
  const response = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query($u:String!,$now:Int,$before:Int){
        recentAcSubmissionList(username:$u,limit:20){title titleSlug timestamp}
        matchedUser(username:$u){
          now:userCalendar(year:$now){submissionCalendar}
          before:userCalendar(year:$before){submissionCalendar}
        }
      }`,
      variables: { u: username, now: year, before: year - 1 },
    }),
  });
  if (!response.ok) throw new Error(`LeetCode answered ${response.status}`);
  const json = await response.json();
  const list = json?.data?.recentAcSubmissionList;
  const user = json?.data?.matchedUser;
  if (!Array.isArray(list) || !user) throw new Error('LeetCode user not found');

  const since = startOfTodaySeconds();
  const solved = new Map<string, Solved>();
  for (const item of list) {
    if (Number(item.timestamp) < since) continue;
    solved.set(item.titleSlug, {
      id: item.titleSlug,
      title: item.title,
      url: `https://leetcode.com/problems/${item.titleSlug}/`,
      time: Number(item.timestamp),
    });
  }

  // LeetCode keys each day by the timestamp of its UTC midnight.
  const calendar: Calendar = {};
  for (const part of [user.before, user.now]) {
    const days = JSON.parse(part?.submissionCalendar ?? '{}') as Record<string, number>;
    for (const [seconds, count] of Object.entries(days)) {
      calendar[new Date(Number(seconds) * 1000).toISOString().slice(0, 10)] = count;
    }
  }
  return { solved: [...solved.values()], calendar };
}

/**
 * Today's accepted problems, and distinct accepted problems per day in the
 * submissions read. With `full`, downloads the whole submission history and
 * also returns that as `calendar`; otherwise reads the latest `count`.
 */
export async function fetchCodeforces(
  handle: string,
  full: boolean,
  count = 100,
): Promise<{
  solved: Solved[];
  calendar?: Calendar;
  /** Accepted problems per day in the submissions that were read. */
  recent: Calendar;
  /** Time of the oldest submission read, or 0 when the whole history was read. */
  oldest: number;
}> {
  const response = await fetch(
    `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}${full ? '' : `&from=1&count=${count}`}`,
    { credentials: 'omit' },
  );
  const json = await response.json().catch(() => null);
  if (json?.status !== 'OK') {
    throw new Error(json?.comment ?? `Codeforces answered ${response.status}`);
  }

  const since = startOfTodaySeconds();
  const solved = new Map<string, Solved>();
  const perDay = new Map<string, Set<string>>();
  for (const item of json.result) {
    if (item.verdict !== 'OK') continue;
    const { contestId, index, name } = item.problem;
    const id = `${contestId}${index}`;

    const day = dayKey(new Date(item.creationTimeSeconds * 1000));
    if (!perDay.has(day)) perDay.set(day, new Set());
    perDay.get(day)!.add(id);

    if (item.creationTimeSeconds < since) continue;
    solved.set(id, {
      id,
      title: `${id}. ${name}`,
      url: `https://codeforces.com/problemset/problem/${contestId}/${index}`,
      time: item.creationTimeSeconds,
    });
  }

  const recent: Calendar = {};
  for (const [day, ids] of perDay) recent[day] = ids.size;
  const last = json.result.at(-1);
  const wholeHistory = full || json.result.length < count;
  return {
    solved: [...solved.values()],
    calendar: full ? recent : undefined,
    recent,
    oldest: wholeHistory || !last ? 0 : last.creationTimeSeconds,
  };
}

/**
 * A year of public contribution counts, read from the same calendar GitHub
 * shows on a profile page. Needs no login and no token.
 */
export async function fetchGitHub(username: string): Promise<Calendar> {
  const response = await fetch(
    `https://github.com/users/${encodeURIComponent(username)}/contributions`,
    { credentials: 'omit' },
  );
  if (response.status === 404) throw new Error('GitHub user not found');
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return parseGitHubCalendar(await response.text());
}

/**
 * Today's commits per repo, read from the activity list on the public GitHub
 * profile page. Needs no login and no token. Repos on the leave-out list are
 * returned but not counted.
 */
export async function fetchGitHubWork(username: string, exclude: string): Promise<RepoWork[]> {
  const today = dayKey();
  const response = await fetch(
    `https://github.com/${encodeURIComponent(username)}?tab=overview&from=${today}&to=${today}`,
    { credentials: 'omit', headers: { 'X-Requested-With': 'XMLHttpRequest' } },
  );
  if (response.status === 404) throw new Error('GitHub user not found');
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return parseGitHubWork(await response.text(), exclude);
}

export async function loadSnapshot(): Promise<Snapshot> {
  const stored = await browser.storage.local.get([
    'settings',
    'progress',
    'history',
    'activity',
    'streakBook',
  ]);
  const settings = { ...DEFAULT_SETTINGS, ...(stored.settings as Partial<Settings>) };
  if (!isTone(settings.tone)) settings.tone = DEFAULT_SETTINGS.tone;
  if (!Array.isArray(settings.restDays)) settings.restDays = [];
  if (!isRecapDay(settings.recapDay)) settings.recapDay = DEFAULT_SETTINGS.recapDay;
  const saved = stored.progress as Progress | undefined;
  return {
    settings,
    progress: saved?.day === dayKey() ? { ...emptyProgress(), ...saved } : emptyProgress(),
    history: (stored.history as Record<string, boolean>) ?? {},
    activity: { ...emptyActivity(), ...(stored.activity as Partial<Activity>) },
    book: { ...emptyBook(), ...(stored.streakBook as Partial<StreakBook>) },
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ settings });
}

/**
 * Asks all three sites what happened today and stores the result.
 * If a site cannot be reached, what we already knew is kept.
 */
export async function refresh(): Promise<Snapshot> {
  const { settings, progress: previous, history, activity, book: stored } = await loadSnapshot();
  const today = dayKey();
  const progress: Progress = { ...previous, checkedAt: Date.now() };
  delete progress.lcError;
  delete progress.cfError;
  delete progress.ghError;

  // The whole Codeforces history is only needed once a day; after that, recent submissions are enough.
  const fullCodeforces = activity.cfDay !== today;
  const message = errorText;

  const [lc, cf, gh] = await Promise.allSettled([
    settings.leetcode ? fetchLeetCode(settings.leetcode) : null,
    settings.codeforces ? fetchCodeforces(settings.codeforces, fullCodeforces) : null,
    settings.github
      ? Promise.allSettled([
          fetchGitHub(settings.github),
          fetchGitHubWork(settings.github, settings.ghExclude),
        ])
      : null,
  ]);

  if (lc.status === 'rejected') progress.lcError = message(lc.reason);
  else if (lc.value) {
    progress.lc = lc.value.solved;
    activity.lc = lc.value.calendar;
  } else {
    progress.lc = [];
    activity.lc = {};
  }

  if (cf.status === 'rejected') progress.cfError = message(cf.reason);
  else if (cf.value) {
    progress.cf = cf.value.solved;
    if (cf.value.calendar) {
      activity.cf = cf.value.calendar;
      activity.cfDay = today;
    } else {
      activity.cf[today] = cf.value.solved.length;
    }
  } else {
    progress.cf = [];
    activity.cf = {};
    activity.cfDay = '';
  }

  if (gh.status === 'rejected') progress.ghError = message(gh.reason);
  else if (gh.value) {
    // The year calendar and today's repos succeed or fail separately.
    const [calendar, repos] = gh.value;
    if (calendar.status === 'fulfilled') activity.gh = calendar.value;
    if (repos.status === 'fulfilled') {
      progress.ghRepos = repos.value;
      progress.gh = repos.value.reduce((sum, repo) => sum + (repo.counted ? repo.count : 0), 0);
    } else {
      progress.ghError = message(repos.reason);
    }
  } else {
    progress.gh = 0;
    progress.ghRepos = [];
    activity.gh = {};
  }

  // Settle past days (rest days, freezes), then decide whether today is a comeback day.
  let book = plan(settle(stored, history, settings.restDays, today), history, today);
  progress.comeback = book.comeback;

  if (isDone(progress, settings)) history[progress.day] = true;
  else delete history[progress.day];

  // Double the goal today repairs a missed yesterday.
  if (repairable(today, history, book.kept) && repairMet(counts(progress), goals(settings))) {
    book = { ...book, kept: { ...book.kept, [addDays(today, -1)]: 'repair' } };
  }
  book = earn(book, currentStreak(today, history, book.kept));

  // Keep the problems solved today for the weekly recap (titles stay on this device).
  const { journal } = await browser.storage.local.get('journal');
  const updated = addToJournal((journal as Journal | undefined) ?? {}, progress);

  await browser.storage.local.set({ progress, history, activity, streakBook: book, journal: updated });
  return { settings, progress, history, activity, book };
}
