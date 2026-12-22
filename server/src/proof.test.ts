import { describe, expect, it } from 'vitest';
import { pickDue } from './progress';
import {
  codeforcesHasCompileError,
  currentProof,
  fullyProven,
  leetCodeHasCode,
  newProofCode,
  provenSites,
} from './proof';
import type { User } from './users';

const reply = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

const names = { leetcode: 'Ana', codeforces: 'ana_cf', github: 'ana-dev', lcProven: '', cfProven: '', githubLogin: '' };

describe('which usernames are proven', () => {
  it('needs the proven name to match the username, ignoring case', () => {
    expect(provenSites({ ...names, lcProven: 'ana', githubLogin: 'Ana-Dev' })).toEqual({ lc: true, cf: false, gh: true });
  });

  it('makes a site unproven again when its username changes', () => {
    expect(provenSites({ ...names, leetcode: 'someone-else', lcProven: 'ana' }).lc).toBe(false);
  });

  it('is fully proven only when every username set is proven', () => {
    expect(fullyProven({ ...names, lcProven: 'Ana', githubLogin: 'ana-dev' })).toBe(false);
    expect(fullyProven({ ...names, lcProven: 'Ana', cfProven: 'ana_cf', githubLogin: 'ana-dev' })).toBe(true);
    expect(fullyProven({ ...names, codeforces: '', lcProven: 'Ana', githubLogin: 'ana-dev' })).toBe(true);
    expect(fullyProven({ ...names, leetcode: '', codeforces: '', github: '' })).toBe(false);
  });
});

describe('proof codes', () => {
  it('are short, and differ each time', () => {
    const code = newProofCode();
    expect(code).toMatch(/^cs-[a-z2-9]{6}$/);
    expect(newProofCode()).not.toBe(code);
  });

  it('end after their time', () => {
    const proof = { proofSite: 'lc', proofCode: 'cs-abcdef', proofUntil: '2026-12-22T10:30:00.000Z' };
    expect(currentProof(proof, Date.parse('2026-12-22T10:00:00Z'))).toMatchObject({ site: 'lc' });
    expect(currentProof(proof, Date.parse('2026-12-22T10:31:00Z'))).toBeNull();
    expect(currentProof({ ...proof, proofSite: '' }, Date.parse('2026-12-22T10:00:00Z'))).toBeNull();
  });
});

describe('reading the proof on the sites', () => {
  it('finds the code in the LeetCode profile summary', async () => {
    const page = { data: { matchedUser: { profile: { aboutMe: 'I code daily. CS-ABCDEF' } } } };
    expect(await leetCodeHasCode('ana', 'cs-abcdef', reply(page))).toBe(true);
    expect(await leetCodeHasCode('ana', 'cs-zzzzzz', reply(page))).toBe(false);
  });

  it('says when the LeetCode user does not exist', async () => {
    await expect(leetCodeHasCode('nobody', 'cs-abcdef', reply({ data: { matchedUser: null } }))).rejects.toThrow(/not found/);
  });

  it('accepts only a Codeforces compile error made after the proof started', async () => {
    const answer = {
      status: 'OK',
      result: [
        { verdict: 'OK', creationTimeSeconds: 2000 },
        { verdict: 'COMPILATION_ERROR', creationTimeSeconds: 900 },
      ],
    };
    expect(await codeforcesHasCompileError('ana', 1000, reply(answer))).toBe(false);
    answer.result.push({ verdict: 'COMPILATION_ERROR', creationTimeSeconds: 1500 });
    expect(await codeforcesHasCompileError('ana', 1000, reply(answer))).toBe(true);
  });

  it('passes on what Codeforces says when it refuses', async () => {
    await expect(
      codeforcesHasCompileError('nobody', 0, reply({ status: 'FAILED', comment: 'handle: User with handle nobody not found' }, 400)),
    ).rejects.toThrow(/not found/);
  });
});

describe('who the timer checks', () => {
  const NOW = Date.parse('2026-12-22T12:00:00Z');
  const user = (id: string, doneDay: string, checkedAt: string) => ({ id, timeZone: 'UTC', doneDay, checkedAt }) as User;

  it('skips people already done today until two hours have passed', () => {
    const picked = pickDue(
      [
        user('done-recently', '2026-12-22', '2026-12-22T11:00:00Z'),
        user('done-long-ago', '2026-12-22', '2026-12-22T09:00:00Z'),
        user('done-yesterday', '2026-12-21', '2026-12-22T11:30:00Z'),
        user('never', '', ''),
      ],
      NOW,
    );
    expect(picked.map((u) => u.id)).toEqual(['done-long-ago', 'done-yesterday', 'never']);
  });

  it('checks at most 8 people in one run', () => {
    const many = Array.from({ length: 20 }, (_, i) => user(`u${i}`, '', ''));
    expect(pickDue(many, NOW)).toHaveLength(8);
  });
});
