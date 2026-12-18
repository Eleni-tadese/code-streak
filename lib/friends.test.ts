import { describe, expect, it } from 'vitest';
import { chaseLine, rankBoard, type Standing } from './friends';

const week = (n: number) => Array.from({ length: 7 }, (_, i) => i < n);
const row = (id: string, total: number, days?: number, you = false): Standing => ({
  id,
  name: id,
  you,
  total,
  week: days === undefined ? undefined : week(days),
});

describe('friends board', () => {
  const rows = [row('Abel', 5, 3), row('You', 2, 6, true), row('Sara', 2, 6), row('Lia', 0)];

  it('ranks this week by active days, then today, with shared places', () => {
    const ranked = rankBoard(rows, 'week');
    expect(ranked.map((r) => [r.id, r.place])).toEqual([
      ['You', 1],
      ['Sara', 1],
      ['Abel', 3],
      ['Lia', 4],
    ]);
  });

  it('ranks today by problems and commits', () => {
    expect(rankBoard(rows, 'today').map((r) => r.id)).toEqual(['Abel', 'You', 'Sara', 'Lia']);
  });

  it('cheers a shared lead and a clear lead', () => {
    expect(chaseLine(rankBoard(rows, 'week'), 'week')).toBe('You share 1st place this week. One more and it is yours.');
    const alone = [row('You', 1, 7, true), row('Abel', 9, 2)];
    expect(chaseLine(rankBoard(alone, 'week'), 'week')).toBe('You lead this week. Keep showing up.');
  });

  it('names only the person just ahead and what closes the gap', () => {
    const behind = [row('Abel', 4, 6), row('Sara', 1, 5), row('You', 3, 4, true), row('Lia', 0, 1)];
    expect(chaseLine(rankBoard(behind, 'week'), 'week')).toBe(
      'You are 3rd this week. Sara is 1 active day ahead. One more day of practice this week catches up.',
    );
    expect(chaseLine(rankBoard(behind, 'today'), 'today')).toBe('You are 2nd today. 1 more problem or commit passes Abel.');
  });

  it('says nothing without friends', () => {
    expect(chaseLine(rankBoard([row('You', 1, 1, true)], 'week'), 'week')).toBe('');
  });
});
