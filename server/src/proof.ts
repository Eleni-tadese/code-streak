/**
 * Proof that a username belongs to the person who typed it, so nobody can show
 * someone else's work on the global board.
 *
 * - GitHub: proven by signing in with that GitHub account.
 * - LeetCode: the person puts a short code in their public profile summary.
 * - Codeforces: the person submits code that does not compile, to any problem.
 *
 * The server only reads public data for this, the same way it reads progress.
 */
import type { User } from './users';

export type ProofSite = 'lc' | 'cf';

/** How long a proof code can be used. */
export const PROOF_MINUTES = 30;

/** Sites ask automated clients to say who they are. No personal details are sent. */
const HEADERS = { 'User-Agent': 'code-streak-server' };

const same = (proven: string, username: string) => proven !== '' && proven.toLowerCase() === username.toLowerCase();

/** Which of the person's usernames are proven. A site with no username is not proven. */
export function provenSites(user: Pick<User, 'leetcode' | 'codeforces' | 'github' | 'lcProven' | 'cfProven' | 'githubLogin'>) {
  return {
    lc: Boolean(user.leetcode) && same(user.lcProven, user.leetcode),
    cf: Boolean(user.codeforces) && same(user.cfProven, user.codeforces),
    gh: Boolean(user.github) && same(user.githubLogin, user.github),
  };
}

/** True when the person has at least one username and every username they set is proven. */
export function fullyProven(user: Parameters<typeof provenSites>[0]): boolean {
  const proven = provenSites(user);
  const set = { lc: Boolean(user.leetcode), cf: Boolean(user.codeforces), gh: Boolean(user.github) };
  return (set.lc || set.cf || set.gh) && (!set.lc || proven.lc) && (!set.cf || proven.cf) && (!set.gh || proven.gh);
}

/** A code like "cs-7kq2xm": short to type, and too random to guess. */
export function newProofCode(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `cs-${Array.from(bytes, (b) => letters[b % letters.length]).join('')}`;
}

/** The proof under way, as the person sees it; null when there is none or it ended. */
export function currentProof(user: Pick<User, 'proofSite' | 'proofCode' | 'proofUntil'>, now = Date.now()) {
  if (!user.proofSite || !user.proofCode || !(Date.parse(user.proofUntil) > now)) return null;
  return { site: user.proofSite as ProofSite, code: user.proofCode, until: user.proofUntil };
}

/** Starts a proof for one site; a new start replaces any earlier code. */
export async function startProof(db: D1Database, userId: string, site: ProofSite, now = Date.now()) {
  const proof = { site, code: newProofCode(), until: new Date(now + PROOF_MINUTES * 60_000).toISOString() };
  await db
    .prepare('UPDATE users SET proof_site = ?, proof_code = ?, proof_until = ? WHERE id = ?')
    .bind(proof.site, proof.code, proof.until, userId)
    .run();
  return proof;
}

/** True when the LeetCode profile summary holds the code. */
export async function leetCodeHasCode(username: string, code: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const response = await fetcher('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { ...HEADERS, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'query($u:String!){matchedUser(username:$u){profile{aboutMe}}}',
      variables: { u: username },
    }),
  });
  if (!response.ok) throw new Error(`LeetCode answered ${response.status}`);
  const json = (await response.json().catch(() => null)) as {
    data?: { matchedUser?: { profile?: { aboutMe?: string | null } } | null };
  } | null;
  const user = json?.data?.matchedUser;
  if (!user) throw new Error('LeetCode user not found');
  return (user.profile?.aboutMe ?? '').toLowerCase().includes(code.toLowerCase());
}

/** True when the handle submitted something that did not compile at or after `since` (seconds). */
export async function codeforcesHasCompileError(handle: string, since: number, fetcher: typeof fetch = fetch): Promise<boolean> {
  const response = await fetcher(
    `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=20`,
    { headers: { ...HEADERS, Accept: 'application/json' } },
  );
  const json = (await response.json().catch(() => null)) as {
    status?: string;
    comment?: string;
    result?: { verdict?: string; creationTimeSeconds: number }[];
  } | null;
  if (json?.status !== 'OK' || !Array.isArray(json.result)) {
    throw new Error(json?.comment ?? `Codeforces answered ${response.status}`);
  }
  return json.result.some((item) => item.verdict === 'COMPILATION_ERROR' && item.creationTimeSeconds >= since);
}

export type ProofResult = { proven: true; site: ProofSite } | { proven: false; problem: string };

/** Looks for the proof on the site. On success the username is stored as proven and the code is used up. */
export async function finishProof(db: D1Database, user: User, fetcher: typeof fetch = fetch, now = Date.now()): Promise<ProofResult> {
  const proof = currentProof(user, now);
  if (!proof) return { proven: false, problem: 'There is no code to check, or it ended. Start again.' };

  let found: boolean;
  let username: string;
  try {
    if (proof.site === 'lc') {
      username = user.leetcode;
      if (!username) return { proven: false, problem: 'Add your LeetCode username first.' };
      found = await leetCodeHasCode(username, proof.code, fetcher);
    } else {
      username = user.codeforces;
      if (!username) return { proven: false, problem: 'Add your Codeforces handle first.' };
      // The code was made PROOF_MINUTES before it ends; only submissions after that count.
      const started = Math.floor((Date.parse(proof.until) - PROOF_MINUTES * 60_000) / 1000);
      found = await codeforcesHasCompileError(username, started, fetcher);
    }
  } catch (error) {
    return { proven: false, problem: `Could not read the site: ${(error as Error).message}` };
  }

  if (!found) {
    return {
      proven: false,
      problem:
        proof.site === 'lc'
          ? `The code ${proof.code} is not in the profile summary of ${username} yet. Save it on LeetCode, then check again.`
          : `No submission by ${username} that failed to compile was found yet. It can take a minute to show.`,
    };
  }
  const sql =
    proof.site === 'lc'
      ? "UPDATE users SET lc_proven = ?, proof_site = '', proof_code = '', proof_until = '' WHERE id = ?"
      : "UPDATE users SET cf_proven = ?, proof_site = '', proof_code = '', proof_until = '' WHERE id = ?";
  await db.prepare(sql).bind(username, user.id).run();
  return { proven: true, site: proof.site };
}
