/**
 * "Next to solve": topics in order from basic to advanced, and unsolved problems
 * at the user's level. Pure rules only; the data is read in `path-build.ts`.
 */
import type { CodeforcesProblem, Difficulty, Pick } from './recap';

export type PathSite = 'lc' | 'cf';

export interface Topic {
  /** The site's own name for the topic, used in requests. */
  id: string;
  name: string;
  /**
   * LeetCode profiles do not count this topic, so there is no telling when it is
   * practised enough. It can be chosen, but the order skips it.
   */
  uncounted?: true;
}

/** Each site's topics, in the order they are worth learning. */
export const PATHS: Record<PathSite, Topic[]> = {
  lc: [
    { id: 'array', name: 'Arrays' },
    { id: 'string', name: 'Strings' },
    { id: 'hash-table', name: 'Hash table' },
    { id: 'sorting', name: 'Sorting' },
    { id: 'two-pointers', name: 'Two pointers' },
    { id: 'prefix-sum', name: 'Prefix sum', uncounted: true },
    { id: 'sliding-window', name: 'Sliding window' },
    { id: 'stack', name: 'Stack' },
    { id: 'binary-search', name: 'Binary search' },
    { id: 'linked-list', name: 'Linked list' },
    { id: 'binary-tree', name: 'Binary tree' },
    { id: 'depth-first-search', name: 'Depth-first search' },
    { id: 'breadth-first-search', name: 'Breadth-first search' },
    { id: 'heap-priority-queue', name: 'Heap', uncounted: true },
    { id: 'greedy', name: 'Greedy' },
    { id: 'backtracking', name: 'Backtracking' },
    { id: 'graph', name: 'Graphs' },
    { id: 'dynamic-programming', name: 'Dynamic programming' },
    { id: 'union-find', name: 'Union-find' },
    { id: 'trie', name: 'Trie' },
  ],
  cf: [
    { id: 'implementation', name: 'Implementation' },
    { id: 'math', name: 'Math' },
    { id: 'strings', name: 'Strings' },
    { id: 'brute force', name: 'Brute force' },
    { id: 'sortings', name: 'Sorting' },
    { id: 'greedy', name: 'Greedy' },
    { id: 'constructive algorithms', name: 'Constructive' },
    { id: 'two pointers', name: 'Two pointers' },
    { id: 'binary search', name: 'Binary search' },
    { id: 'number theory', name: 'Number theory' },
    { id: 'data structures', name: 'Data structures' },
    { id: 'dp', name: 'Dynamic programming' },
    { id: 'bitmasks', name: 'Bitmasks' },
    { id: 'dfs and similar', name: 'DFS and similar' },
    { id: 'graphs', name: 'Graphs' },
    { id: 'trees', name: 'Trees' },
    { id: 'dsu', name: 'Union-find' },
    { id: 'combinatorics', name: 'Combinatorics' },
    { id: 'shortest paths', name: 'Shortest paths' },
  ],
};

/** Solved problems per topic before the path moves on; then it goes round again, deeper. */
export const ROUNDS = [10, 25, 50];
/** Below this many solved, a topic still counts as new, so its problems stay easy. */
const NEW_TOPIC = ROUNDS[0]!;
/** Suggestions kept ready, so "Another one" answers at once. */
export const QUEUE = 15;

export type Counts = Record<string, number>;

export function isTopic(site: PathSite, id: unknown): id is string {
  return PATHS[site].some((topic) => topic.id === id);
}

export function topicName(site: PathSite, id: string): string {
  return PATHS[site].find((topic) => topic.id === id)?.name ?? id;
}

/** Solved problems in a topic. An uncounted topic borrows the number of the one before it, to set its difficulty. */
export function practised(site: PathSite, id: string, solved: Counts): number {
  const topics = PATHS[site];
  let at = topics.findIndex((topic) => topic.id === id);
  while (at > 0 && topics[at]!.uncounted) at--;
  return solved[topics[at]?.id ?? id] ?? 0;
}

export function isCounted(site: PathSite, id: string): boolean {
  return !PATHS[site].find((topic) => topic.id === id)?.uncounted;
}

/** The first topic in order that still needs practice; after the last round, the least practised. */
export function nextTopic(site: PathSite, solved: Counts): { id: string; goal: number } {
  const topics = PATHS[site].filter((topic) => !topic.uncounted);
  const count = (id: string) => solved[id] ?? 0;
  for (const goal of ROUNDS) {
    const topic = topics.find(({ id }) => count(id) < goal);
    if (topic) return { id: topic.id, goal };
  }
  const least = topics.reduce((a, b) => (count(b.id) < count(a.id) ? b : a));
  return { id: least.id, goal: count(least.id) + 1 };
}

/** Easy while a topic is new, then Medium. Hard is never suggested. */
export function lcAim(solvedInTopic: number): Difficulty {
  return solvedInTopic < NEW_TOPIC ? 'Easy' : 'Medium';
}

/** Topics later in the path that are still new: problems that need them can wait. */
function laterTopics(site: PathSite, topic: string, solved: Counts): Set<string> {
  const topics = PATHS[site];
  const at = topics.findIndex(({ id }) => id === topic);
  return new Set(topics.slice(at + 1).map(({ id }) => id).filter((id) => practised(site, id, solved) < NEW_TOPIC));
}

/** Problems that need no later topic first; the order is otherwise kept. */
function simplestFirst<T>(problems: T[], tags: (problem: T) => string[], later: Set<string>): T[] {
  const waits = (problem: T) => tags(problem).some((tag) => later.has(tag));
  return [...problems.filter((p) => !waits(p)), ...problems.filter(waits)];
}

export interface LeetCodeListed {
  title: string;
  titleSlug: string;
  difficulty: Difficulty;
  isPaidOnly: boolean;
  acRate: number;
  topicTags: { slug: string }[];
}

/** Free LeetCode problems of one topic that are not known to be solved. */
export function lcQueue(list: LeetCodeListed[], topic: string, solved: Counts, known: Set<string>): Pick[] {
  const open = list.filter((p) => !p.isPaidOnly && p.difficulty !== 'Hard' && !known.has(p.titleSlug));
  // LeetCode lists the classic problems first, which suits Easy; for Medium, the most often solved come first.
  const ordered = [
    ...open.filter((p) => p.difficulty === 'Easy'),
    ...open.filter((p) => p.difficulty === 'Medium').sort((a, b) => b.acRate - a.acRate),
  ];
  const aim = lcAim(practised('lc', topic, solved));
  const later = laterTopics('lc', topic, solved);
  const level = (difficulty: Difficulty) =>
    simplestFirst(ordered.filter((p) => p.difficulty === difficulty), (p) => p.topicTags.map((t) => t.slug), later);
  return [...level(aim), ...level(aim === 'Easy' ? 'Medium' : 'Easy')].slice(0, QUEUE).map((p) => ({
    site: 'lc',
    key: `lc:${p.titleSlug}`,
    title: p.title,
    url: `https://leetcode.com/problems/${p.titleSlug}/`,
    difficulty: p.difficulty,
    why: topicName('lc', topic),
  }));
}

export type CodeforcesListed = CodeforcesProblem & { solvedCount: number };

/**
 * Unsolved Codeforces problems of one topic near `level` (a rating), the most often
 * solved first. A new topic starts below the level. Nothing far above it is suggested.
 */
export function cfQueue(
  list: CodeforcesListed[],
  topic: string,
  solved: Counts,
  known: { ids: Set<string>; names: Set<string> },
  level: number,
): Pick[] {
  const isNew = (solved[topic] ?? 0) < NEW_TOPIC;
  const low = Math.max(800, isNew ? level - 200 : level - 100);
  const high = Math.max(800, isNew ? level : level + 100);
  // The same problem is often in two contests (Div. 1 and Div. 2), so names are compared too.
  const open = list.filter(
    (p) =>
      p.rating !== undefined &&
      p.rating <= level + 300 &&
      !p.tags.includes('*special') &&
      !known.ids.has(`${p.contestId}${p.index}`) &&
      !known.names.has(p.name),
  );
  const near = open.filter((p) => p.rating! >= low && p.rating! <= high).sort((a, b) => b.solvedCount - a.solvedCount);
  const easier = open.filter((p) => p.rating! < low).sort((a, b) => b.rating! - a.rating! || b.solvedCount - a.solvedCount);
  // Some topics have no easy problems; then their easiest ones, up to 300 above the level.
  const harder = open.filter((p) => p.rating! > high).sort((a, b) => a.rating! - b.rating! || b.solvedCount - a.solvedCount);
  const ordered = [...simplestFirst(near, (p) => p.tags, laterTopics('cf', topic, solved)), ...easier, ...harder];
  return ordered.slice(0, QUEUE).map((p) => ({
    site: 'cf',
    key: `cf:${p.contestId}${p.index}`,
    title: `${p.contestId}${p.index}. ${p.name}`,
    url: `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`,
    rating: p.rating,
    why: topicName('cf', topic),
  }));
}

export interface SitePath {
  username: string;
  /** The topic the user chose, or '' when the path chooses. */
  choice: string;
  /** The topic the suggestions are from. */
  topic: string;
  counts: Counts;
  queue: Pick[];
  /** The day it was built, YYYY-MM-DD. */
  day: string;
}

export interface Path {
  lc?: SitePath;
  cf?: SitePath;
  /** LeetCode's daily challenge, on LeetCode's own (UTC) date. */
  daily?: { date: string; pick: Pick };
  errors?: Partial<Record<PathSite, string>>;
}

/** The suggestions still open, in order. */
export function openPicks(queue: Pick[], solved: Set<string>): Pick[] {
  return queue.filter((pick) => !solved.has(pick.key));
}

/** True when a site's suggestions have to be read again. */
export function isStale(site: SitePath | undefined, username: string, choice: string, today: string, solved: Set<string>): boolean {
  if (!site || site.username !== username || site.choice !== choice || site.day !== today) return true;
  return site.queue.length > 0 && openPicks(site.queue, solved).length === 0;
}

/** Moves one suggestion to the end, so another one comes up. */
export function moveToEnd(queue: Pick[], key: string): Pick[] {
  return [...queue.filter((pick) => pick.key !== key), ...queue.filter((pick) => pick.key === key)];
}
