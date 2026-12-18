/**
 * The weekly recap: pure rules only, so they can be tested without the network.
 * The data is read in `recap-build.ts`.
 */
import { addDays, weekday, type Keep } from './streak';

/** The day the week ends and the recap opens: Sunday (0) or Friday (5). */
export type RecapDay = 0 | 5;

export const RECAP_DAYS: { value: RecapDay; label: string }[] = [
  { value: 0, label: 'Sunday' },
  { value: 5, label: 'Friday' },
];

/** The recap for a week opens from this hour on its last day. */
export const RECAP_HOUR = 17;

/** A recap that was missed (the browser was closed) is still built this many days later. */
export const RECAP_GRACE_DAYS = 2;

export function isRecapDay(value: unknown): value is RecapDay {
  return value === 0 || value === 5;
}

export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export interface Problem {
  site: 'lc' | 'cf';
  id: string;
  title: string;
  url: string;
  /** When it was accepted, in seconds since 1970. */
  time?: number;
  difficulty?: Difficulty;
  rating?: number;
  tags: string[];
}

/** A problem suggested for next week. */
export interface Pick {
  site: 'lc' | 'cf';
  /** "lc:two-sum" or "cf:1791C", also used to remember a skipped pick. */
  key: string;
  title: string;
  url: string;
  difficulty?: Difficulty;
  rating?: number;
  why: string;
}

export interface TopicCount {
  name: string;
  count: number;
  /** Never solved a problem with this topic before this week. */
  isNew: boolean;
}

export interface Rhythm {
  /** Problems solved in the morning (5–12), afternoon (12–17), evening (17–21) and night (21–5). */
  buckets: [number, number, number, number];
  label: string;
}

export interface RecapWeekDay {
  day: string;
  met: boolean;
  kept?: Keep;
}

export interface Recap {
  /** First and last day of the week, YYYY-MM-DD. */
  start: string;
  end: string;
  builtAt: number;
  days: RecapWeekDay[];
  daysMet: number;
  lastWeekDaysMet: number;
  problems: Problem[];
  /** Problems solved the week before, when it is known. */
  lastWeekCount: number | null;
  topics: TopicCount[];
  /** Topics with few solved problems, worth growing next. */
  grow: { site: 'lc' | 'cf'; name: string; solved: number; url: string }[];
  rhythm: Rhythm | null;
  github: { commits: number; activeDays: number } | null;
  picks: Pick[];
  streak: number;
  best: number;
  freezes: number;
  /** Sites that could not be read, as words for the user. */
  errors: string[];
}

/**
 * The last day of the most recent finished week. On the recap day itself the week
 * counts as finished from RECAP_HOUR on.
 */
export function recapEnd(today: string, hour: number, recapDay: RecapDay): string {
  let day = today;
  if (weekday(day) === recapDay && hour >= RECAP_HOUR) return day;
  do day = addDays(day, -1);
  while (weekday(day) !== recapDay);
  return day;
}

/** True when the recap ending on `end` is still worth building and announcing today. */
export function recapDue(today: string, end: string): boolean {
  return end <= today && addDays(end, RECAP_GRACE_DAYS) >= today;
}

/** The 7 days ending on `end`, oldest first. */
export function weekOf(end: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
}

export function inWeek(day: string, end: string): boolean {
  return day >= addDays(end, -6) && day <= end;
}

/** A hopeful title and line for the opening card. */
export function opening(daysMet: number, problems: number): { title: string; line: string } {
  if (daysMet === 7) return { title: 'A perfect week.', line: 'Seven days out of seven. That is what consistency looks like.' };
  if (daysMet >= 5) return { title: 'A strong week.', line: `${daysMet} days on goal. The habit is holding.` };
  if (daysMet >= 3) return { title: 'A steady week.', line: `${daysMet} days on goal. Every one of them counts.` };
  if (daysMet >= 1 || problems > 0) {
    return { title: 'You showed up.', line: 'Some practice beats none. Next week builds on this one.' };
  }
  return { title: 'A quiet week.', line: 'It happens. Next week starts fresh, and one problem is enough to begin.' };
}

/** "3 more than last week", "the same as last week", or nothing when unknown. */
export function compare(now: number, before: number | null, unit: string): string {
  if (before === null) return '';
  const diff = now - before;
  const units = (n: number) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (diff > 0) return `${units(diff)} more than last week`;
  if (diff < 0 && now === 0) return `Last week had ${units(before)}. Next week is yours`;
  if (diff < 0) return `${units(-diff)} fewer than last week, still on the board`;
  return now ? 'The same as last week, steady' : '';
}

/** When in the day the problems were solved, and a name for it. Needs at least 3 times. */
export function rhythmOf(times: number[]): Rhythm | null {
  if (times.length < 3) return null;
  const buckets: [number, number, number, number] = [0, 0, 0, 0];
  for (const seconds of times) {
    const hour = new Date(seconds * 1000).getHours();
    if (hour >= 5 && hour < 12) buckets[0]++;
    else if (hour >= 12 && hour < 17) buckets[1]++;
    else if (hour >= 17 && hour < 21) buckets[2]++;
    else buckets[3]++;
  }
  const labels = ['Early riser', 'Afternoon solver', 'Evening solver', 'Night owl'];
  const top = buckets.indexOf(Math.max(...buckets));
  return { buckets, label: labels[top]! };
}

/** Topics of this week's problems, most practised first. */
export function topicsOf(problems: Problem[], isNew: (site: 'lc' | 'cf', name: string) => boolean): TopicCount[] {
  const counts = new Map<string, TopicCount>();
  for (const problem of problems) {
    for (const tag of problem.tags) {
      const name = tidyTopic(tag);
      const entry = counts.get(name) ?? { name, count: 0, isNew: false };
      entry.count++;
      if (isNew(problem.site, tag)) entry.isNew = true;
      counts.set(name, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Codeforces writes topics in lower case ("two pointers"); show them like LeetCode's. */
export function tidyTopic(tag: string): string {
  return tag
    .split(' ')
    .map((word) => (word === 'and' ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

/** A Codeforces rating a little above what was usually solved: the median, plus 100. */
export function targetRating(ratings: number[]): number {
  if (!ratings.length) return 800;
  const sorted = [...ratings].sort((a, b) => a - b);
  const median = sorted[Math.floor((sorted.length - 1) / 2)]!;
  return Math.min(3500, Math.max(800, Math.floor(median / 100) * 100 + 100));
}

export interface CodeforcesProblem {
  contestId: number;
  index: string;
  name: string;
  rating?: number;
  tags: string[];
}

/**
 * Unsolved Codeforces problems in a rating window, newest contests first (the order
 * the problem list comes in).
 */
export function pickCodeforces(
  problems: CodeforcesProblem[],
  solved: Set<string>,
  low: number,
  high: number,
  count: number,
  why: string,
): Pick[] {
  const picks: Pick[] = [];
  for (const problem of problems) {
    const id = `${problem.contestId}${problem.index}`;
    if (solved.has(id) || problem.rating === undefined) continue;
    if (problem.rating < low || problem.rating > high) continue;
    picks.push({
      site: 'cf',
      key: `cf:${id}`,
      title: `${id}. ${problem.name}`,
      url: `https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`,
      rating: problem.rating,
      why,
    });
    if (picks.length === count) break;
  }
  return picks;
}

export interface SimilarProblem {
  title: string;
  titleSlug: string;
  difficulty: Difficulty;
  /** The problem from this week it is similar to. */
  from: string;
}

export const LEVEL: Record<Difficulty, number> = { Easy: 0, Medium: 1, Hard: 2 };

/** The difficulty to aim for next: one step above what was usual this week, at most Hard. */
export function nextDifficulty(problems: Problem[]): Difficulty {
  const levels = problems.filter((p) => p.difficulty).map((p) => LEVEL[p.difficulty!]);
  if (!levels.length) return 'Easy';
  const usual = Math.round(levels.reduce((a, b) => a + b, 0) / levels.length);
  return (['Medium', 'Medium', 'Hard'] as const)[usual] ?? 'Medium';
}

/**
 * LeetCode problems similar to this week's ones, not known to be solved, the
 * aimed-for difficulty first, and at most one per problem it came from.
 */
export function pickLeetCode(similar: SimilarProblem[], known: Set<string>, aim: Difficulty, count: number): Pick[] {
  const seen = new Set<string>();
  const usedFrom = new Set<string>();
  const ordered = [...similar].sort(
    (a, b) => Math.abs(LEVEL[a.difficulty] - LEVEL[aim]) - Math.abs(LEVEL[b.difficulty] - LEVEL[aim]),
  );
  const picks: Pick[] = [];
  for (const problem of ordered) {
    if (known.has(problem.titleSlug) || seen.has(problem.titleSlug) || usedFrom.has(problem.from)) continue;
    seen.add(problem.titleSlug);
    usedFrom.add(problem.from);
    picks.push({
      site: 'lc',
      key: `lc:${problem.titleSlug}`,
      title: problem.title,
      url: `https://leetcode.com/problems/${problem.titleSlug}/`,
      difficulty: problem.difficulty,
      why: `Similar to ${problem.from}, which you solved this week`,
    });
    if (picks.length === count) break;
  }
  return picks;
}

/** Core LeetCode topics; the one with the fewest solved problems is the one to grow. */
export const LEETCODE_CORE = [
  'Hash Table', 'Two Pointers', 'Binary Search', 'Sliding Window', 'Stack', 'Linked List',
  'Binary Tree', 'Graph Theory', 'Breadth-First Search', 'Depth-First Search', 'Dynamic Programming',
  'Greedy', 'Heap (Priority Queue)', 'Backtracking', 'Prefix Sum', 'Union-Find', 'Trie',
];

/** Core Codeforces topics, in the same spirit. */
export const CODEFORCES_CORE = [
  'implementation', 'math', 'greedy', 'brute force', 'constructive algorithms', 'sortings',
  'strings', 'binary search', 'two pointers', 'dp', 'graphs', 'number theory',
  'data structures', 'dfs and similar', 'trees', 'bitmasks', 'combinatorics',
  'shortest paths', 'dsu',
];

/** The core topic with the fewest solved problems; ties go to the earlier, more basic one. */
export function weakest(core: string[], solved: (topic: string) => number): { name: string; solved: number } {
  let best = { name: core[0]!, solved: solved(core[0]!) };
  for (const name of core.slice(1)) {
    const count = solved(name);
    if (count < best.solved) best = { name, solved: count };
  }
  return best;
}
