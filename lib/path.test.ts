import { describe, expect, it } from 'vitest';
import {
  PATHS, cfQueue, isStale, lcQueue, moveToEnd, nextTopic, openPicks,
  type CodeforcesListed, type Counts, type LeetCodeListed, type SitePath,
} from './path';
import type { Difficulty } from './recap';

const all = (site: 'lc' | 'cf', n: number): Counts => Object.fromEntries(PATHS[site].map((t) => [t.id, n]));
const lc = (titleSlug: string, difficulty: Difficulty, tags = ['array'], more: Partial<LeetCodeListed> = {}): LeetCodeListed => ({
  title: titleSlug, titleSlug, difficulty, isPaidOnly: false, acRate: 50, topicTags: tags.map((slug) => ({ slug })), ...more,
});
const cf = (contestId: number, rating: number | undefined, solvedCount = 100, tags = ['math']): CodeforcesListed => ({
  contestId, index: 'A', name: `P${contestId}`, rating, tags, solvedCount,
});
const none = { ids: new Set<string>(), names: new Set<string>() };
const keys = (picks: { key: string }[]) => picks.map((p) => p.key);

describe('the order of topics', () => {
  it('starts at the first topic and moves on after 10 solved', () => {
    expect(nextTopic('lc', {})).toEqual({ id: 'array', goal: 10 });
    expect(nextTopic('lc', { array: 10 }).id).toBe('string');
    expect(nextTopic('cf', { implementation: 12, math: 9 }).id).toBe('math');
  });

  it('skips topics LeetCode does not count, instead of waiting on them for ever', () => {
    const { 'prefix-sum': _, 'heap-priority-queue': __, ...counted } = all('lc', 10);
    expect(nextTopic('lc', { ...counted, 'sliding-window': 0 }).id).toBe('sliding-window');
    expect(nextTopic('lc', counted)).toEqual({ id: 'array', goal: 25 });
    // Chosen by hand, such a topic is as hard as the one before it.
    const list = [lc('e', 'Easy', ['prefix-sum']), lc('m', 'Medium', ['prefix-sum'])];
    expect(keys(lcQueue(list, 'prefix-sum', { 'two-pointers': 3 }, new Set()))[0]).toBe('lc:e');
    expect(keys(lcQueue(list, 'prefix-sum', { 'two-pointers': 12 }, new Set()))[0]).toBe('lc:m');
  });

  it('goes round again, deeper, and ends with the least practised', () => {
    expect(nextTopic('lc', all('lc', 10))).toEqual({ id: 'array', goal: 25 });
    expect(nextTopic('cf', { ...all('cf', 80), dp: 60 }).id).toBe('dp');
  });
});

describe('LeetCode suggestions', () => {
  it('leaves out solved, paid and Hard problems', () => {
    const list = [lc('solved', 'Easy'), lc('paid', 'Easy', ['array'], { isPaidOnly: true }), lc('hard', 'Hard'), lc('ok', 'Easy')];
    expect(keys(lcQueue(list, 'array', {}, new Set(['solved'])))).toEqual(['lc:ok']);
  });

  it('starts Easy in a new topic and Medium after 10 solved', () => {
    const list = [lc('m-rare', 'Medium', ['array'], { acRate: 30 }), lc('m-usual', 'Medium', ['array'], { acRate: 70 }), lc('e', 'Easy')];
    expect(keys(lcQueue(list, 'array', {}, new Set()))[0]).toBe('lc:e');
    expect(keys(lcQueue(list, 'array', { array: 10 }, new Set()))).toEqual(['lc:m-usual', 'lc:m-rare', 'lc:e']);
  });

  it('keeps problems that need a later, new topic for later', () => {
    const list = [lc('needs-trie', 'Easy', ['array', 'trie']), lc('plain', 'Easy')];
    expect(keys(lcQueue(list, 'array', {}, new Set()))).toEqual(['lc:plain', 'lc:needs-trie']);
    expect(keys(lcQueue(list, 'array', { trie: 10 }, new Set()))[0]).toBe('lc:needs-trie');
  });
});

describe('Codeforces suggestions', () => {
  it('stays near the level and never goes far above it', () => {
    const list = [cf(1, 2000), cf(2, 1300), cf(3, 1200, 200), cf(4, 1000, 500), cf(5, 800), cf(6, undefined)];
    expect(keys(cfQueue(list, 'math', {}, none, 1200))).toEqual(['cf:4A', 'cf:3A', 'cf:5A', 'cf:2A']);
    expect(keys(cfQueue(list, 'math', { math: 10 }, none, 1200))).toEqual(['cf:3A', 'cf:2A', 'cf:4A', 'cf:5A']);
  });

  it('leaves out solved problems, also under their other contest', () => {
    const list = [cf(1, 800), cf(2, 800), cf(3, 800)];
    expect(keys(cfQueue(list, 'math', {}, { ids: new Set(['1A']), names: new Set(['P2']) }, 800))).toEqual(['cf:3A']);
  });
});

describe('the queue', () => {
  const queue = lcQueue([lc('a', 'Easy'), lc('b', 'Easy')], 'array', {}, new Set());
  const site: SitePath = { username: 'me', choice: '', topic: 'array', counts: {}, queue, day: '2026-12-21' };

  it('brings the next problem up when one is solved or swapped', () => {
    expect(keys(openPicks(queue, new Set(['lc:a'])))).toEqual(['lc:b']);
    expect(keys(moveToEnd(queue, 'lc:a'))).toEqual(['lc:b', 'lc:a']);
  });

  it('is read again on a new day, a new choice, a new user or when all are solved', () => {
    const stale = (s: SitePath | undefined, user = 'me', choice = '', day = '2026-12-21', solved: string[] = []) =>
      isStale(s, user, choice, day, new Set(solved));
    expect(stale(site)).toBe(false);
    expect(stale(undefined)).toBe(true);
    expect(stale(site, 'you')).toBe(true);
    expect(stale(site, 'me', 'stack')).toBe(true);
    expect(stale(site, 'me', '', '2026-12-22')).toBe(true);
    expect(stale(site, 'me', '', '2026-12-21', ['lc:a', 'lc:b'])).toBe(true);
    expect(stale({ ...site, queue: [] })).toBe(false);
  });
});
