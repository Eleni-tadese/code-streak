/**
 * Reads what "Next to solve" needs: solved problems per topic, and the public
 * problem list of one topic. Runs in the background script; the pages read the
 * result from storage. See `path.ts` for the rules.
 */
import { browser } from 'wxt/browser';
import { dayKey, errorText, type Journal, type Settings } from './core';
import {
  cfQueue, isStale, isTopic, lcAim, lcQueue, nextTopic, openPicks, practised,
  type CodeforcesListed, type Counts, type LeetCodeListed, type Path, type PathSite, type SitePath,
} from './path';
import { LEVEL, targetRating, type CodeforcesProblem, type Difficulty, type Pick } from './recap';
import { CODEFORCES_GAP_MS, codeforces, leetCodeQuery, wait } from './recap-build';

export type Choices = Partial<Record<PathSite, string>>;

interface Stored {
  path: Path;
  choices: Choices;
  /** Keys of the LeetCode problems known to be solved: seen on the profile, or marked by the user. */
  solved: Set<string>;
}

/** The suggestions, the chosen topics, and what is known to be solved. */
export async function loadPath(settings: Settings): Promise<Stored> {
  const stored = await browser.storage.local.get(['path', 'pathChoice', 'lcKnown', 'recapSkipped', 'journal']);
  const known = stored.lcKnown as { username: string; slugs: string[] } | undefined;
  const solved = new Set<string>();
  if (known && known.username === settings.leetcode) known.slugs.forEach((slug) => solved.add(`lc:${slug}`));
  if (Array.isArray(stored.recapSkipped)) (stored.recapSkipped as string[]).forEach((key) => solved.add(key));
  for (const day of Object.values((stored.journal as Journal | undefined) ?? {})) {
    day.lc.forEach((p) => solved.add(`lc:${p.id}`));
    day.cf.forEach((p) => solved.add(`cf:${p.id}`));
  }
  return { path: (stored.path as Path | undefined) ?? {}, choices: (stored.pathChoice as Choices | undefined) ?? {}, solved };
}

const validChoice = (site: PathSite, choice: string | undefined) => (isTopic(site, choice) ? choice : '');

const LIST = `query($s:Int,$f:QuestionListFilterInput){
  questionList(categorySlug:"",skip:$s,limit:100,filters:$f){data{title titleSlug difficulty isPaidOnly acRate topicTags{slug}}}
}`;

async function leetCodeTopic(topic: string, difficulty: Difficulty, skip = 0): Promise<LeetCodeListed[]> {
  const data = await leetCodeQuery<{ questionList: { data: LeetCodeListed[] } | null }>(LIST, {
    s: skip,
    f: { tags: [topic], difficulty: difficulty.toUpperCase() },
  });
  return data.questionList?.data ?? [];
}

async function buildLeetCode(username: string, choice: string, solvedKeys: Set<string>) {
  const data = await leetCodeQuery<{
    recentAcSubmissionList: { titleSlug: string }[] | null;
    matchedUser: { tagProblemCounts: Record<string, { tagSlug: string; problemsSolved: number }[]> } | null;
    activeDailyCodingChallengeQuestion: {
      date: string;
      question: { title: string; titleSlug: string; difficulty: Difficulty; isPaidOnly: boolean };
    } | null;
  }>(
    `query($u:String!){
      recentAcSubmissionList(username:$u,limit:20){titleSlug}
      matchedUser(username:$u){tagProblemCounts{
        advanced{tagSlug problemsSolved} intermediate{tagSlug problemsSolved} fundamental{tagSlug problemsSolved}
      }}
      activeDailyCodingChallengeQuestion{date question{title titleSlug difficulty isPaidOnly}}
    }`,
    { u: username },
  );
  if (!data.matchedUser) throw new Error('LeetCode user not found');

  const counts: Counts = {};
  for (const tag of Object.values(data.matchedUser.tagProblemCounts).flat()) counts[tag.tagSlug] = tag.problemsSolved;
  const known = new Set([...solvedKeys].filter((key) => key.startsWith('lc:')).map((key) => key.slice(3)));
  for (const item of data.recentAcSubmissionList ?? []) known.add(item.titleSlug);

  const topic = choice || nextTopic('lc', counts).id;
  const aim = lcAim(practised('lc', topic, counts));
  let queue: Pick[] = [];
  const list: LeetCodeListed[] = [];
  // Usually one page is enough; more are read only when most of it is already solved.
  for (let page = 0; page < 3 && queue.length < 5; page++) {
    const more = await leetCodeTopic(topic, aim, page * 100);
    list.push(...more);
    queue = lcQueue(list, topic, counts, known);
    if (more.length < 100) break;
  }
  if (queue.length < 5) {
    list.push(...(await leetCodeTopic(topic, aim === 'Easy' ? 'Medium' : 'Easy')));
    queue = lcQueue(list, topic, counts, known);
  }

  const today = data.activeDailyCodingChallengeQuestion;
  const q = today?.question;
  const daily: Path['daily'] =
    today && q && !q.isPaidOnly && LEVEL[q.difficulty] <= LEVEL[aim]
      ? {
          date: today.date,
          pick: {
            site: 'lc', key: `lc:${q.titleSlug}`, title: q.title, difficulty: q.difficulty,
            url: `https://leetcode.com/problems/${q.titleSlug}/`, why: 'Daily challenge',
          },
        }
      : undefined;
  const site: SitePath = { username, choice, topic, counts, queue, day: dayKey() };
  return { site, daily, slugs: [...known] };
}

async function buildCodeforces(username: string, choice: string): Promise<SitePath> {
  // The daily check may just have asked Codeforces something.
  await wait(CODEFORCES_GAP_MS);
  const submissions = await codeforces<{ verdict?: string; creationTimeSeconds: number; problem: CodeforcesProblem }[]>(
    `user.status?handle=${encodeURIComponent(username)}`,
  );
  const first = new Map<string, CodeforcesProblem>();
  const ratings: number[] = [];
  // The list comes newest first, so the first ratings are the latest ones.
  for (const { verdict, problem } of submissions) {
    const id = `${problem.contestId}${problem.index}`;
    if (verdict !== 'OK' || first.has(id)) continue;
    first.set(id, problem);
    if (problem.rating && ratings.length < 30) ratings.push(problem.rating);
  }
  const counts: Counts = {};
  for (const problem of first.values()) for (const tag of problem.tags) counts[tag] = (counts[tag] ?? 0) + 1;

  const topic = choice || nextTopic('cf', counts).id;
  await wait(CODEFORCES_GAP_MS);
  const { problems, problemStatistics } = await codeforces<{
    problems: CodeforcesProblem[];
    problemStatistics: { contestId: number; index: string; solvedCount: number }[];
  }>(`problemset.problems?tags=${encodeURIComponent(topic)}`);
  const solvedCount = new Map(problemStatistics.map((s) => [`${s.contestId}${s.index}`, s.solvedCount]));
  const list: CodeforcesListed[] = problems.map((p) => ({ ...p, solvedCount: solvedCount.get(`${p.contestId}${p.index}`) ?? 0 }));
  const known = { ids: new Set(first.keys()), names: new Set([...first.values()].map((p) => p.name)) };
  return { username, choice, topic, counts, queue: cfQueue(list, topic, counts, known, targetRating(ratings)), day: dayKey() };
}

/** Reads new suggestions for each site that needs them. A site that fails keeps its old ones. */
export async function refreshPath(settings: Settings): Promise<void> {
  const { path, choices, solved } = await loadPath(settings);
  const today = dayKey();
  const choice = { lc: validChoice('lc', choices.lc), cf: validChoice('cf', choices.cf) };
  const wants = {
    lc: Boolean(settings.leetcode) && isStale(path.lc, settings.leetcode, choice.lc, today, solved),
    cf: Boolean(settings.codeforces) && isStale(path.cf, settings.codeforces, choice.cf, today, solved),
  };
  if (!wants.lc && !wants.cf) return;

  const [lc, cf] = await Promise.allSettled([
    wants.lc ? buildLeetCode(settings.leetcode, choice.lc, solved) : null,
    wants.cf ? buildCodeforces(settings.codeforces, choice.cf) : null,
  ]);
  // Read again: "Another one" may have changed the order meanwhile.
  const next: Path = { ...(await loadPath(settings)).path };
  const errors = { ...next.errors };
  if (wants.lc) {
    delete errors.lc;
    if (lc.status === 'rejected') errors.lc = errorText(lc.reason);
    else if (lc.value) {
      next.lc = lc.value.site;
      next.daily = lc.value.daily;
      await browser.storage.local.set({ lcKnown: { username: settings.leetcode, slugs: lc.value.slugs } });
    }
  }
  if (wants.cf) {
    delete errors.cf;
    if (cf.status === 'rejected') errors.cf = errorText(cf.reason);
    else if (cf.value) next.cf = cf.value;
  }
  next.errors = errors;
  await browser.storage.local.set({ path: next });
}

/** What the pages show for one site right now, or null when it is still being read. */
export function currentPick({ path, choices, solved }: Stored, site: PathSite, username: string): Pick | null {
  const part = path[site];
  if (!part || part.username !== username || part.choice !== validChoice(site, choices[site])) return null;
  return openPicks(part.queue, solved)[0] ?? null;
}
