import { describe, expect, it } from 'vitest';
import { addToJournal, type Progress } from './core';
import {
  compare,
  nextDifficulty,
  opening,
  pickCodeforces,
  pickLeetCode,
  recapDue,
  recapEnd,
  rhythmOf,
  targetRating,
  tidyTopic,
  topicsOf,
  weakest,
  weekOf,
  type Problem,
} from './recap';

const at = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, '0')}:30:00`).getTime() / 1000;

describe('recap week', () => {
  // 2026-12-13 is a Sunday, 2026-12-11 a Friday.
  it('ends on the recap day once the evening comes', () => {
    expect(recapEnd('2026-12-13', 18, 0)).toBe('2026-12-13');
    expect(recapEnd('2026-12-13', 10, 0)).toBe('2026-12-06');
    expect(recapEnd('2026-12-14', 9, 0)).toBe('2026-12-13');
    expect(recapEnd('2026-12-14', 9, 5)).toBe('2026-12-11');
  });

  it('is still announced two days late, not later', () => {
    expect(recapDue('2026-12-13', '2026-12-13')).toBe(true);
    expect(recapDue('2026-12-15', '2026-12-13')).toBe(true);
    expect(recapDue('2026-12-16', '2026-12-13')).toBe(false);
  });

  it('has seven days ending on the last one', () => {
    expect(weekOf('2026-12-13')).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
    ]);
  });
});

describe('recap words', () => {
  it('opens hopeful at every level', () => {
    expect(opening(7, 14).title).toBe('A perfect week.');
    expect(opening(5, 9).title).toBe('A strong week.');
    expect(opening(0, 2).title).toBe('You showed up.');
    expect(opening(0, 0).title).toBe('A quiet week.');
  });

  it('compares with last week without blame', () => {
    expect(compare(9, 6, 'problem')).toBe('3 problems more than last week');
    expect(compare(4, 5, 'day')).toBe('1 day fewer than last week, still on the board');
    expect(compare(0, 3, 'day')).toBe('Last week had 3 days. Next week is yours');
    expect(compare(5, null, 'day')).toBe('');
  });

  it('names Codeforces topics like LeetCode ones', () => {
    expect(tidyTopic('dfs and similar')).toBe('Dfs and Similar');
    expect(tidyTopic('two pointers')).toBe('Two Pointers');
  });
});

describe('recap numbers', () => {
  it('finds the time of day most problems were solved', () => {
    expect(rhythmOf([at('2026-12-08', 22), at('2026-12-09', 23), at('2026-12-10', 9)])?.label).toBe('Night owl');
    expect(rhythmOf([at('2026-12-08', 7)])).toBeNull();
  });

  it('counts topics and marks new ones', () => {
    const problems: Problem[] = [
      { site: 'lc', id: 'a', title: 'A', url: '', tags: ['Array', 'Two Pointers'] },
      { site: 'cf', id: '1A', title: '1A', url: '', tags: ['two pointers'] },
      { site: 'lc', id: 'b', title: 'B', url: '', tags: ['Array'] },
    ];
    const topics = topicsOf(problems, (site, tag) => site === 'cf' && tag === 'two pointers');
    expect(topics).toEqual([
      { name: 'Array', count: 2, isNew: false },
      { name: 'Two Pointers', count: 2, isNew: true },
    ]);
  });

  it('aims a little above the usual rating', () => {
    expect(targetRating([])).toBe(800);
    expect(targetRating([800, 900, 1000, 1200])).toBe(1000);
    expect(targetRating([1450])).toBe(1500);
  });

  it('aims for Medium after easy weeks and Hard after hard ones', () => {
    const p = (difficulty: 'Easy' | 'Medium' | 'Hard'): Problem => ({ site: 'lc', id: difficulty, title: '', url: '', tags: [], difficulty });
    expect(nextDifficulty([])).toBe('Easy');
    expect(nextDifficulty([p('Easy'), p('Easy')])).toBe('Medium');
    expect(nextDifficulty([p('Hard'), p('Hard')])).toBe('Hard');
  });

  it('picks the weakest core topic, earlier ones first on a tie', () => {
    const solved: Record<string, number> = { a: 4, b: 1, c: 1 };
    expect(weakest(['a', 'b', 'c'], (t) => solved[t] ?? 0)).toEqual({ name: 'b', solved: 1 });
  });
});

describe('recap picks', () => {
  it('suggests only unsolved Codeforces problems in the rating window', () => {
    const list = [
      { contestId: 3, index: 'A', name: 'Solved', rating: 1000, tags: [] },
      { contestId: 3, index: 'B', name: 'Too hard', rating: 1600, tags: [] },
      { contestId: 2, index: 'C', name: 'Unrated', tags: [] },
      { contestId: 2, index: 'A', name: 'Good', rating: 1100, tags: [] },
      { contestId: 1, index: 'A', name: 'Also good', rating: 1000, tags: [] },
    ];
    const picks = pickCodeforces(list, new Set(['3A']), 1000, 1100, 1, 'why');
    expect(picks).toEqual([
      { site: 'cf', key: 'cf:2A', title: '2A. Good', url: 'https://codeforces.com/problemset/problem/2/A', rating: 1100, why: 'why' },
    ]);
  });

  it('suggests unsolved similar LeetCode problems, the aimed difficulty first, one per source', () => {
    const similar = [
      { title: '3Sum', titleSlug: '3sum', difficulty: 'Medium' as const, from: 'Two Sum' },
      { title: 'Two Sum II', titleSlug: 'two-sum-ii', difficulty: 'Medium' as const, from: 'Two Sum' },
      { title: 'Easy one', titleSlug: 'easy-one', difficulty: 'Easy' as const, from: 'Valid Palindrome' },
      { title: 'Done', titleSlug: 'done', difficulty: 'Medium' as const, from: 'Valid Palindrome' },
    ];
    const picks = pickLeetCode(similar, new Set(['done']), 'Medium', 5);
    expect(picks.map((p) => p.key)).toEqual(['lc:3sum', 'lc:easy-one']);
    expect(picks[0]!.why).toBe('Similar to Two Sum, which you solved this week');
  });
});

describe('journal', () => {
  it('keeps 14 days of solved problems and replaces today', () => {
    const progress = {
      day: '2026-12-20',
      lc: [{ id: 'two-sum', title: 'Two Sum', url: 'u', time: 5 }],
      cf: [],
    } as unknown as Progress;
    const journal = addToJournal(
      { '2026-12-06': { lc: [], cf: [] }, '2026-12-07': { lc: [], cf: [] }, '2026-12-20': { lc: [], cf: [] } },
      progress,
    );
    expect(Object.keys(journal).sort()).toEqual(['2026-12-07', '2026-12-20']);
    expect(journal['2026-12-20']!.lc).toEqual([{ id: 'two-sum', title: 'Two Sum', url: 'u', time: 5 }]);
  });
});
