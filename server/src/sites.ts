/**
 * Today's counts on each site, read the same way the extension reads them:
 * public data only, no cookies, no tokens. The GitHub page reader is shared
 * with the extension, so both always agree on what a page means.
 */
import { parseGitHubWork } from '../../lib/parse';
import { dayIn, startOfDaySeconds } from './time';

/** Sites ask automated clients to say who they are. No personal details are sent. */
const HEADERS = { 'User-Agent': 'code-streak-server' };

/** Distinct problems accepted on LeetCode since the start of today. */
export async function leetCodeToday(username: string, timeZone: string): Promise<number> {
  const response = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { ...HEADERS, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query($u:String!){
        recentAcSubmissionList(username:$u,limit:20){titleSlug timestamp}
        matchedUser(username:$u){username}
      }`,
      variables: { u: username },
    }),
  });
  if (!response.ok) throw new Error(`LeetCode answered ${response.status}`);
  const json = (await response.json().catch(() => null)) as {
    data?: { recentAcSubmissionList?: { titleSlug: string; timestamp: string }[]; matchedUser?: unknown };
  } | null;
  const list = json?.data?.recentAcSubmissionList;
  if (!Array.isArray(list) || !json?.data?.matchedUser) throw new Error('LeetCode user not found');

  const since = startOfDaySeconds(timeZone);
  return new Set(list.filter((item) => Number(item.timestamp) >= since).map((item) => item.titleSlug)).size;
}

/** Distinct problems accepted on Codeforces since the start of today. */
export async function codeforcesToday(handle: string, timeZone: string): Promise<number> {
  const response = await fetch(
    `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=100`,
    { headers: { ...HEADERS, Accept: 'application/json' } },
  );
  const json = (await response.json().catch(() => null)) as {
    status?: string;
    comment?: string;
    result?: { verdict?: string; creationTimeSeconds: number; problem: { contestId?: number; index: string } }[];
  } | null;
  if (json?.status !== 'OK' || !Array.isArray(json.result)) {
    throw new Error(json?.comment ?? `Codeforces answered ${response.status}`);
  }

  const since = startOfDaySeconds(timeZone);
  const solved = new Set<string>();
  for (const item of json.result) {
    if (item.verdict === 'OK' && item.creationTimeSeconds >= since) {
      solved.add(`${item.problem.contestId}${item.problem.index}`);
    }
  }
  return solved.size;
}

/** Commits today in repos that count, from the public GitHub profile page. */
export async function gitHubToday(username: string, exclude: string, timeZone: string): Promise<number> {
  const today = dayIn(timeZone);
  const response = await fetch(
    `https://github.com/${encodeURIComponent(username)}?tab=overview&from=${today}&to=${today}`,
    // GitHub answers 406 to a request that does not say it accepts HTML; browsers say so by themselves.
    { headers: { ...HEADERS, Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' } },
  );
  if (response.status === 404) throw new Error('GitHub user not found');
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const repos = parseGitHubWork(await response.text(), exclude);
  return repos.reduce((sum, repo) => sum + (repo.counted ? repo.count : 0), 0);
}

/** A request that never reached the site fails with a TypeError. */
export function errorText(reason: unknown): string {
  return reason instanceof TypeError
    ? 'no connection to the site'
    : String((reason as Error)?.message ?? reason);
}
