// Streak rules: freezes, rest days, repair and the comeback day. Kept free of
// browser APIs, so the same rules can run in tests, the server and the phone app.

/** Why a day without the goal met did not break the streak. */
export type Keep = 'freeze' | 'rest' | 'repair';

/** Everything the streak rules remember between days. */
export interface StreakBook {
  /** Days kept alive without the goal met, and why. */
  kept: Record<string, Keep>;
  /** Freezes ready to cover a missed day. */
  freezes: number;
  /** The streak length at which the last freeze was earned, so none is earned twice. */
  earnedAt: number;
  /** The last day whose outcome is final (yesterday, once settled). '' before the first check. */
  settledUntil: string;
  /** The longest streak so far. */
  best: number;
  /** The day the plan below was decided. */
  planDay: string;
  /** True when today asks for just one problem, to make coming back easy. */
  comeback: boolean;
}

export type DayState =
  | 'setup' // no username yet
  | 'done' // goal met today
  | 'rest' // a rest day: no goal, no reminders
  | 'repair' // yesterday was missed, but double today brings the streak back
  | 'comeback' // back after a break: one problem is enough today
  | 'start' // no streak yet: today can be day one
  | 'urgent' // the goal is open and the day is nearly over
  | 'open'; // the goal is open

export const MAX_FREEZES = 2;
/** One freeze is earned for every this many days of streak. */
export const FREEZE_EVERY = 7;
/** From this hour on, an open goal is urgent. */
export const URGENT_HOUR = 21;
/** Streak lengths worth celebrating. */
export const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365, 500, 1000];

export function emptyBook(): StreakBook {
  return { kept: {}, freezes: 0, earnedAt: 0, settledUntil: '', best: 0, planDay: '', comeback: false };
}

/** The day `n` days after `day` (YYYY-MM-DD, local calendar). */
export function addDays(day: string, n: number): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + n);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${dayOfMonth}`;
}

/** 0 for Sunday up to 6 for Saturday. */
export function weekday(day: string): number {
  return new Date(`${day}T12:00:00`).getDay();
}

/**
 * The streak that ends on `day`: met days count, kept days bridge the gap
 * without counting, and any other day ends it.
 */
export function streakEnding(
  day: string,
  history: Record<string, boolean>,
  kept: Record<string, Keep>,
): number {
  let count = 0;
  let cursor = day;
  // A ten-year cap, so a broken record can never loop forever.
  for (let i = 0; i < 3660; i++) {
    if (history[cursor]) count++;
    else if (!kept[cursor]) break;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/** The streak today: it includes today once today is met or kept, otherwise it ends yesterday and is still alive. */
export function currentStreak(
  today: string,
  history: Record<string, boolean>,
  kept: Record<string, Keep>,
): number {
  return history[today] || kept[today]
    ? streakEnding(today, history, kept)
    : streakEnding(addDays(today, -1), history, kept);
}

/**
 * Makes the outcome of every past day final. A missed rest day is kept; a
 * missed day with a freeze ready is kept and uses the freeze; anything else
 * stays missed. Only days after the last check are looked at, so changing the
 * rest days never rewrites the past.
 */
export function settle(
  book: StreakBook,
  history: Record<string, boolean>,
  restDays: number[],
  today: string,
): StreakBook {
  const yesterday = addDays(today, -1);
  if (!book.settledUntil) return { ...book, settledUntil: yesterday };
  if (book.settledUntil >= yesterday) return book;

  const next = { ...book, kept: { ...book.kept } };
  // Months away from the browser are not settled day by day: a freeze cannot cover them anyway.
  let day = addDays(book.settledUntil, 1);
  if (day < addDays(today, -60)) day = addDays(today, -60);

  for (; day <= yesterday; day = addDays(day, 1)) {
    if (history[day] || next.kept[day]) continue;
    if (restDays.includes(weekday(day))) {
      next.kept[day] = 'rest';
    } else if (next.freezes > 0 && streakEnding(addDays(day, -1), history, next.kept) > 0) {
      next.kept[day] = 'freeze';
      next.freezes--;
    }
  }
  next.settledUntil = yesterday;
  return next;
}

/** Earns a freeze for every full week of streak, and remembers the best streak. */
export function earn(book: StreakBook, streak: number): StreakBook {
  const next = { ...book, best: Math.max(book.best, streak) };
  const weeks = Math.floor(streak / FREEZE_EVERY) * FREEZE_EVERY;
  // A streak that broke starts earning again from its new length.
  if (streak < next.earnedAt) next.earnedAt = weeks;
  if (weeks > next.earnedAt) {
    next.freezes = Math.min(MAX_FREEZES, next.freezes + 1);
    next.earnedAt = weeks;
  }
  return next;
}

/** Yesterday was missed but the streak before it was alive, so double work today can repair it. */
export function repairable(
  today: string,
  history: Record<string, boolean>,
  kept: Record<string, Keep>,
): boolean {
  const yesterday = addDays(today, -1);
  return (
    !history[yesterday] &&
    !kept[yesterday] &&
    streakEnding(addDays(yesterday, -1), history, kept) > 0
  );
}

/**
 * Decides once a day whether today is a comeback day: no streak alive, no
 * repair possible, but practice before. Deciding once means meeting the small
 * goal later in the day does not take the comeback away again.
 */
export function plan(book: StreakBook, history: Record<string, boolean>, today: string): StreakBook {
  if (book.planDay === today) return book;
  const practisedBefore = Object.keys(history).some((day) => day < today && history[day]);
  const comeback =
    practisedBefore &&
    !repairable(today, history, book.kept) &&
    currentStreak(today, history, book.kept) === 0;
  return { ...book, planDay: today, comeback };
}

/** True when every site with a goal has at least twice its goal today. */
export function repairMet(counts: Record<string, number>, goals: Record<string, number>): boolean {
  const sites = Object.keys(goals).filter((key) => (goals[key] ?? 0) > 0);
  return sites.length > 0 && sites.every((key) => (counts[key] ?? 0) >= 2 * (goals[key] ?? 0));
}

/** How much is still needed today to repair yesterday, per site. */
export function repairLeft(
  counts: Record<string, number>,
  goals: Record<string, number>,
): Record<string, number> {
  const left: Record<string, number> = {};
  for (const [key, goal] of Object.entries(goals)) {
    if (goal > 0) left[key] = Math.max(2 * goal - (counts[key] ?? 0), 0);
  }
  return left;
}

/** How today looks, which decides the colours, the messages and whether to remind. */
export function dayState(input: {
  configured: boolean;
  done: boolean;
  today: string;
  history: Record<string, boolean>;
  book: StreakBook;
  restDays: number[];
  hour: number;
}): DayState {
  const { configured, done, today, history, book, restDays, hour } = input;
  if (!configured) return 'setup';
  if (done) return 'done';
  if (repairable(today, history, book.kept)) return 'repair';
  if (restDays.includes(weekday(today))) return 'rest';
  if (book.planDay === today && book.comeback) return 'comeback';
  if (currentStreak(today, history, book.kept) === 0) return 'start';
  return hour >= URGENT_HOUR ? 'urgent' : 'open';
}
