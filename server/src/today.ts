/**
 * How a user's day looks on the server: the same states, colours, streak and
 * mixed wordings as the extension, from the shared rules in ../../lib.
 * Built only from the per-day counts already stored, so nothing new is kept.
 * Freezes and rest days live in the extension for now and are not known here.
 */
import { message, situation, type Message } from '../../lib/messages';
import {
  addDays,
  currentStreak,
  dayState,
  emptyBook,
  plan,
  repairLeft,
  repairMet,
  streakEnding,
  type DayState,
  type Keep,
} from '../../lib/streak';
import type { DayProgress, Site } from './progress';
import { dayIn, hourIn } from './time';
import type { User } from './users';

/** Same colour families as the extension. Green only ever means the goal is met. */
export type Mood = 'green' | 'amber' | 'red' | 'grey' | 'ink';

const MOOD: Record<DayState, Mood> = {
  done: 'green',
  open: 'amber',
  start: 'amber',
  comeback: 'amber',
  urgent: 'red',
  repair: 'red',
  rest: 'grey',
  setup: 'ink',
};

const NAMES: Record<Site, string> = { lc: 'LeetCode', cf: 'Codeforces', gh: 'GitHub' };

export interface TodayView {
  day: string;
  state: DayState;
  mood: Mood;
  streak: number;
  best: number;
  counts: Record<Site, number>;
  goals: Record<Site, number>;
  /** What is still open today, in words. */
  left: string;
  message: Message;
}

/** Goals of the sites that have a username; the others are left out. */
export function goalsOf(user: User): Record<Site, number> {
  return {
    lc: user.leetcode ? user.lcGoal : 0,
    cf: user.codeforces ? user.cfGoal : 0,
    gh: user.github ? user.ghGoal : 0,
  };
}

function inWords(left: Record<string, number>): string {
  const parts = Object.entries(left)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `${n} ${NAMES[key as Site]}`);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * Missed days that were repaired: the day after had at least twice the goal on
 * every site, while the streak before the missed day was still alive.
 */
export function repairedDays(days: DayProgress[], goals: Record<Site, number>): Record<string, Keep> {
  const history: Record<string, boolean> = {};
  for (const d of days) if (d.done) history[d.day] = true;
  const kept: Record<string, Keep> = {};
  // Oldest first, so an earlier repair can keep a later streak alive.
  for (const d of [...days].sort((a, b) => a.day.localeCompare(b.day))) {
    const missed = addDays(d.day, -1);
    if (history[missed] || kept[missed]) continue;
    if (streakEnding(addDays(missed, -1), history, kept) === 0) continue;
    if (repairMet({ lc: d.lc, cf: d.cf, gh: d.gh }, goals)) kept[missed] = 'repair';
  }
  return kept;
}

/** The longest run of met (or kept) days. */
export function bestStreak(history: Record<string, boolean>, kept: Record<string, Keep>): number {
  let best = 0;
  for (const day of Object.keys(history)) {
    if (history[addDays(day, 1)] || kept[addDays(day, 1)]) continue; // not the end of a run
    best = Math.max(best, streakEnding(day, history, kept));
  }
  return best;
}

/**
 * Today for one user. `days` are the stored days (any order, today included if
 * checked); `variant` rotates the wording, for example the reminder number.
 */
export function todayView(user: User, days: DayProgress[], variant = 0, now = new Date()): TodayView {
  const today = dayIn(user.timeZone, now);
  const hour = hourIn(user.timeZone, now);
  const goals = goalsOf(user);
  const todayRow = days.find((d) => d.day === today);
  const counts = { lc: todayRow?.lc ?? 0, cf: todayRow?.cf ?? 0, gh: todayRow?.gh ?? 0 };

  const history: Record<string, boolean> = {};
  for (const d of days) if (d.done) history[d.day] = true;
  const kept = repairedDays(days, goals);
  const book = plan({ ...emptyBook(), kept }, history, today);
  const configured = Boolean(user.leetcode || user.codeforces || user.github);

  const state = dayState({ configured, done: Boolean(todayRow?.done), today, history, book, restDays: [], hour });
  const streak = currentStreak(today, history, kept);
  const atStake = state === 'repair' ? streakEnding(addDays(today, -2), history, kept) : streak;
  const left = inWords(
    Object.fromEntries((Object.keys(goals) as Site[]).map((site) => [site, Math.max(goals[site] - counts[site], 0)])),
  );
  const best = Math.max(bestStreak(history, kept), streak);

  return {
    day: today,
    state,
    mood: MOOD[state],
    streak,
    best,
    counts,
    goals,
    left,
    message: message(
      situation(state, hour, streak),
      { streak: atStake, best, left, repairLeft: state === 'repair' ? inWords(repairLeft(counts, goals)) : '' },
      variant + Number(today.slice(8)),
    ),
  };
}
