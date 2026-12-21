/**
 * Builds the weekly recap from public data: the journal of problems solved this
 * fortnight, LeetCode problem details, and the Codeforces history and problem list.
 * Runs in the background script; the result is stored and shown by the recap page.
 */
import { browser } from 'wxt/browser';
import { dayKey, errorText, type Journal, type Snapshot } from './core';
import {
  CODEFORCES_CORE,
  LEETCODE_CORE,
  LEVEL,
  inWeek,
  nextDifficulty,
  pickCodeforces,
  pickLeetCode,
  rhythmOf,
  targetRating,
  tidyTopic,
  topicsOf,
  weakest,
  weekOf,
  type CodeforcesProblem,
  type Difficulty,
  type Pick,
  type Problem,
  type Recap,
  type SimilarProblem,
} from './recap';
import { addDays, currentStreak } from './streak';

/** Codeforces asks for at most one request every 2 seconds. */
export const CODEFORCES_GAP_MS = 2100;

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function leetCodeQuery<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`LeetCode answered ${response.status}`);
  const json = await response.json();
  if (!json?.data) throw new Error('LeetCode sent no data');
  return json.data as T;
}

export async function codeforces<T>(path: string): Promise<T> {
  const response = await fetch(`https://codeforces.com/api/${path}`, { credentials: 'omit' });
  const json = await response.json().catch(() => null);
  if (json?.status !== 'OK') throw new Error(json?.comment ?? `Codeforces answered ${response.status}`);
  return json.result as T;
}

/** A GraphQL field name for the n-th problem in a batched query. */
const alias = (n: number) => `q${n}`;
/** Slugs are letters, digits and dashes; anything else is left out of a query. */
const safeSlug = (slug: string) => /^[a-z0-9-]+$/.test(slug);

interface LeetCodeDetail {
  titleSlug: string;
  title: string;
  difficulty: Difficulty;
  isPaidOnly: boolean;
  topicTags: { name: string }[];
  similarQuestions: string;
}

/** Details of several problems in one request. */
async function leetCodeDetails(slugs: string[], fields: string): Promise<Map<string, LeetCodeDetail>> {
  const list = slugs.filter(safeSlug);
  const details = new Map<string, LeetCodeDetail>();
  if (!list.length) return details;
  const body = list.map((slug, n) => `${alias(n)}:question(titleSlug:"${slug}"){titleSlug ${fields}}`);
  const data = await leetCodeQuery<Record<string, LeetCodeDetail | null>>(`query{${body.join(' ')}}`);
  for (const detail of Object.values(data)) if (detail) details.set(detail.titleSlug, detail);
  return details;
}

interface LeetCodePart {
  problems: Problem[];
  /** Null when neither the journal nor LeetCode's 20 latest reach back to last week. */
  lastWeek: number | null;
  /** Problems solved per topic over all time, by topic name. */
  topicTotals: Map<string, number>;
  picks: Pick[];
  grow?: Recap['grow'][number];
}

async function leetCodePart(username: string, journal: Journal, end: string, skipped: Set<string>): Promise<LeetCodePart> {
  const start = addDays(end, -6);
  const data = await leetCodeQuery<{
    recentAcSubmissionList: { title: string; titleSlug: string; timestamp: string }[] | null;
    matchedUser: { tagProblemCounts: Record<string, { tagName: string; tagSlug: string; problemsSolved: number }[]> } | null;
    activeDailyCodingChallengeQuestion: {
      date: string;
      question: { title: string; titleSlug: string; difficulty: Difficulty; isPaidOnly: boolean };
    } | null;
  }>(
    `query($u:String!){
      recentAcSubmissionList(username:$u,limit:20){title titleSlug timestamp}
      matchedUser(username:$u){tagProblemCounts{
        advanced{tagName tagSlug problemsSolved} intermediate{tagName tagSlug problemsSolved} fundamental{tagName tagSlug problemsSolved}
      }}
      activeDailyCodingChallengeQuestion{date question{title titleSlug difficulty isPaidOnly}}
    }`,
    { u: username },
  );
  if (!data.matchedUser) throw new Error('LeetCode user not found');

  // Solved problems by slug with the day they were solved: the journal, plus the 20 latest from LeetCode.
  const solved = new Map<string, { title: string; day: string; time?: number }>();
  for (const [day, entry] of Object.entries(journal)) {
    for (const item of entry.lc) if (!solved.has(item.id)) solved.set(item.id, { title: item.title, day, time: item.time });
  }
  for (const item of data.recentAcSubmissionList ?? []) {
    const time = Number(item.timestamp);
    const day = dayKey(new Date(time * 1000));
    const known = solved.get(item.titleSlug);
    if (!known || day < known.day) solved.set(item.titleSlug, { title: item.title, day, time });
  }

  const weekSlugs = [...solved].filter(([, item]) => inWeek(item.day, end)).map(([slug]) => slug);
  const lastWeekStart = addDays(start, -7);
  const recent = data.recentAcSubmissionList ?? [];
  const oldestRecent = recent.length ? dayKey(new Date(Math.min(...recent.map((r) => Number(r.timestamp))) * 1000)) : '';
  const reachesLastWeek =
    Object.keys(journal).some((day) => day >= lastWeekStart && day < start) ||
    recent.length < 20 ||
    oldestRecent < lastWeekStart;
  const lastWeek = reachesLastWeek
    ? [...solved.values()].filter((item) => item.day >= lastWeekStart && item.day < start).length
    : null;

  const details = await leetCodeDetails(weekSlugs, 'title difficulty topicTags{name} similarQuestions');
  const problems: Problem[] = weekSlugs.map((slug) => {
    const item = solved.get(slug)!;
    const detail = details.get(slug);
    return {
      site: 'lc',
      id: slug,
      title: item.title,
      url: `https://leetcode.com/problems/${slug}/`,
      time: item.time,
      difficulty: detail?.difficulty,
      tags: detail?.topicTags.map((tag) => tag.name) ?? [],
    };
  });

  // LeetCode lists only topics it counts for this user; a topic missing here is not known to be 0.
  const topicTotals = new Map<string, number>();
  const topicSlugs = new Map<string, string>();
  for (const group of Object.values(data.matchedUser.tagProblemCounts)) {
    for (const tag of group) {
      topicTotals.set(tag.tagName, tag.problemsSolved);
      topicSlugs.set(tag.tagName, tag.tagSlug);
    }
  }

  // Similar problems to this week's ones, without the ones known to be solved, skipped or for paying members.
  const known = new Set([...solved.keys(), ...[...skipped].map((key) => key.replace(/^lc:/, ''))]);
  const similar: SimilarProblem[] = [];
  for (const problem of problems) {
    try {
      const list = JSON.parse(details.get(problem.id)?.similarQuestions ?? '[]') as SimilarProblem[];
      for (const item of list) similar.push({ ...item, from: problem.title });
    } catch {
      // A problem without a readable list just adds no suggestions.
    }
  }
  const aim = nextDifficulty(problems);
  const candidates = pickLeetCode(similar, known, aim, 8);
  const free = await leetCodeDetails(candidates.map((pick) => pick.key.slice(3)), 'isPaidOnly');
  const picks = candidates.filter((pick) => free.get(pick.key.slice(3))?.isPaidOnly === false).slice(0, 4);

  const daily = data.activeDailyCodingChallengeQuestion?.question;
  // The daily challenge only when it is not harder than the level aimed for.
  if (daily && !daily.isPaidOnly && !known.has(daily.titleSlug) && LEVEL[daily.difficulty] <= LEVEL[aim]) {
    picks.unshift({
      site: 'lc',
      key: `lc:${daily.titleSlug}`,
      title: daily.title,
      url: `https://leetcode.com/problems/${daily.titleSlug}/`,
      difficulty: daily.difficulty,
      why: `LeetCode's daily challenge of ${data.activeDailyCodingChallengeQuestion!.date}`,
    });
  }

  const core = LEETCODE_CORE.filter((topic) => topicTotals.has(topic));
  const low = core.length ? weakest(core, (topic) => topicTotals.get(topic)!) : null;
  return {
    problems,
    lastWeek,
    topicTotals,
    picks,
    grow: low
      ? { site: 'lc', name: low.name, solved: low.solved, url: `https://leetcode.com/problem-list/${topicSlugs.get(low.name)}/` }
      : undefined,
  };
}

interface CodeforcesPart {
  problems: Problem[];
  lastWeek: number;
  /** Topics solved before this week. */
  before: Set<string>;
  picks: Pick[];
  grow?: Recap['grow'][number];
}

async function codeforcesPart(handle: string, end: string, skipped: Set<string>): Promise<CodeforcesPart> {
  const start = addDays(end, -6);
  const lastWeekStart = addDays(start, -7);
  const submissions = await codeforces<
    { verdict?: string; creationTimeSeconds: number; problem: CodeforcesProblem }[]
  >(`user.status?handle=${encodeURIComponent(handle)}`);

  // The first accepted time of each problem; the list comes newest first.
  const first = new Map<string, { time: number; problem: CodeforcesProblem }>();
  for (const item of submissions) {
    if (item.verdict !== 'OK') continue;
    const id = `${item.problem.contestId}${item.problem.index}`;
    first.set(id, { time: item.creationTimeSeconds, problem: item.problem });
  }

  const problems: Problem[] = [];
  const before = new Set<string>();
  const topicSolved = new Map<string, number>();
  const ratings: { time: number; rating: number }[] = [];
  let lastWeek = 0;
  for (const [id, { time, problem }] of first) {
    const day = dayKey(new Date(time * 1000));
    for (const tag of problem.tags) topicSolved.set(tag, (topicSolved.get(tag) ?? 0) + 1);
    if (problem.rating) ratings.push({ time, rating: problem.rating });
    if (day < start) problem.tags.forEach((tag) => before.add(tag));
    if (day >= lastWeekStart && day < start) lastWeek++;
    if (!inWeek(day, end)) continue;
    problems.push({
      site: 'cf',
      id,
      title: `${id}. ${problem.name}`,
      url: `https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`,
      time,
      rating: problem.rating,
      tags: problem.tags,
    });
  }

  // Aim a little above the last 30 rated problems solved.
  const recentRatings = ratings.sort((a, b) => b.time - a.time).slice(0, 30).map((r) => r.rating);
  const target = targetRating(recentRatings);
  const solvedOrSkipped = new Set([...first.keys(), ...[...skipped].map((key) => key.replace(/^cf:/, ''))]);

  // One topic to grow (the core topic with the fewest solves) and one to go deeper in (this week's most practised).
  const low = weakest(CODEFORCES_CORE, (topic) => topicSolved.get(topic) ?? 0);
  const weekTopics = topicsOf(problems, () => false);
  const deeper = weekTopics.map((t) => t.name.toLowerCase()).find((name) => name !== low.name && CODEFORCES_CORE.includes(name));

  // Alternate: grow the weak topic, then go deeper in this week's, so both show up.
  await wait(CODEFORCES_GAP_MS);
  const lowList = await codeforces<{ problems: CodeforcesProblem[] }>(`problemset.problems?tags=${encodeURIComponent(low.name)}`);
  const grow = pickCodeforces(lowList.problems, solvedOrSkipped, target - 100, target, 3, low.solved === 0
      ? `${tidyTopic(low.name)}: a topic you have not solved on Codeforces yet, at an easy level`
      : `${tidyTopic(low.name)}: one of your weakest topics (${low.solved} solved)`);
  let more: Pick[] = [];
  if (deeper) {
    await wait(CODEFORCES_GAP_MS);
    const list = await codeforces<{ problems: CodeforcesProblem[] }>(`problemset.problems?tags=${encodeURIComponent(deeper)}`);
    const taken = new Set([...solvedOrSkipped, ...grow.map((p) => p.key.slice(3))]);
    more = pickCodeforces(list.problems, taken, target, target + 100, 3, `${tidyTopic(deeper)}, like this week's problems, a little harder`);
  }
  const picks: Pick[] = [];
  for (let i = 0; i < 3; i++) picks.push(...[grow[i], more[i]].filter((p): p is Pick => Boolean(p)));

  return {
    problems,
    lastWeek,
    before,
    picks,
    grow: {
      site: 'cf',
      name: tidyTopic(low.name),
      solved: low.solved,
      url: `https://codeforces.com/problemset?tags=${encodeURIComponent(low.name)}`,
    },
  };
}

/** Builds the recap for the week ending on `end`. A site that fails is left out and named in `errors`. */
export async function buildRecap(snapshot: Snapshot, journal: Journal, end: string, skipped: Set<string>): Promise<Recap> {
  const { settings, history, book, activity } = snapshot;
  const days = weekOf(end);
  const lastWeekDays = weekOf(addDays(end, -7));
  const errors: string[] = [];

  const [lc, cf] = await Promise.allSettled([
    settings.leetcode ? leetCodePart(settings.leetcode, journal, end, skipped) : null,
    settings.codeforces ? codeforcesPart(settings.codeforces, end, skipped) : null,
  ]);
  const lcPart = lc.status === 'fulfilled' ? lc.value : null;
  const cfPart = cf.status === 'fulfilled' ? cf.value : null;
  if (lc.status === 'rejected') errors.push(`LeetCode: ${errorText(lc.reason)}`);
  if (cf.status === 'rejected') errors.push(`Codeforces: ${errorText(cf.reason)}`);

  const problems = [...(lcPart?.problems ?? []), ...(cfPart?.problems ?? [])].sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  const thisWeek = (site: 'lc' | 'cf', tag: string) => problems.filter((p) => p.site === site && p.tags.includes(tag)).length;
  const isNew = (site: 'lc' | 'cf', tag: string) =>
    site === 'cf'
      ? !(cfPart?.before.has(tag) ?? true)
      : (lcPart?.topicTotals.get(tag) ?? Infinity) <= thisWeek('lc', tag);

  const ghDays = days.map((day) => activity.gh[day] ?? 0);
  const lastWeekKnown =
    (!settings.leetcode || (lcPart !== null && lcPart.lastWeek !== null)) && (!settings.codeforces || cfPart !== null);

  return {
    start: days[0]!,
    end,
    builtAt: Date.now(),
    days: days.map((day) => ({ day, met: Boolean(history[day]), kept: book.kept[day] })),
    daysMet: days.filter((day) => history[day]).length,
    lastWeekDaysMet: lastWeekDays.filter((day) => history[day]).length,
    problems,
    lastWeekCount: lastWeekKnown ? (lcPart?.lastWeek ?? 0) + (cfPart?.lastWeek ?? 0) : null,
    topics: topicsOf(problems, isNew),
    grow: [lcPart?.grow, cfPart?.grow].filter((g): g is Recap['grow'][number] => Boolean(g)),
    rhythm: rhythmOf(problems.map((p) => p.time).filter((t): t is number => Boolean(t))),
    github: settings.github
      ? { commits: ghDays.reduce((a, b) => a + b, 0), activeDays: ghDays.filter((n) => n > 0).length }
      : null,
    picks: [...(lcPart?.picks ?? []), ...(cfPart?.picks ?? [])],
    streak: currentStreak(dayKey(), history, book.kept),
    best: book.best,
    freezes: book.freezes,
    errors,
  };
}

/** Builds the recap for `end`, stores it, and returns it. */
export async function buildAndStoreRecap(snapshot: Snapshot, end: string): Promise<Recap> {
  const stored = await browser.storage.local.get(['journal', 'recapSkipped']);
  const skipped = new Set(Array.isArray(stored.recapSkipped) ? (stored.recapSkipped as string[]) : []);
  const recap = await buildRecap(snapshot, (stored.journal as Journal | undefined) ?? {}, end, skipped);
  await browser.storage.local.set({ recap });
  return recap;
}
