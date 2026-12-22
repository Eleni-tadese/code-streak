import { describe, expect, it } from 'vitest';
import { buildBoard, newInviteCode, readBoardName, readGroupName, readInviteCode, rowId, shownName } from './boards';

// 15 December 2026, 22:30 UTC: already the 16th in Addis Ababa (UTC+3), still the 15th in UTC.
const NOW = new Date('2026-12-15T22:30:00Z');

const person = (id: string, more: Partial<{ board_name: string; github: string; leetcode: string; codeforces: string; time_zone: string }> = {}) => ({
  id,
  board_name: '',
  github: '',
  leetcode: `${id}-lc`,
  codeforces: '',
  time_zone: 'UTC',
  github_login: '',
  lc_proven: '',
  cf_proven: '',
  ...more,
});
const day = (user_id: string, day: string, lc = 0, cf = 0, gh = 0, done = 0) => ({ user_id, day, lc, cf, gh, done });

describe('invite codes and names', () => {
  it('makes codes that read back, typed loosely', () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(readInviteCode(code.toLowerCase())).toBe(code);
    expect(readInviteCode('abcd-efgh 23')).toBe('ABCDEFGH23');
    expect(readInviteCode('ABCDEFGH10')).toBeNull(); // 1 and 0 are never used
    expect(readInviteCode('SHORT')).toBeNull();
    expect(readInviteCode(42)).toBeNull();
  });

  it('accepts plain group and board names only', () => {
    expect(readGroupName('  A2SV   Addis  ')).toBe('A2SV Addis');
    expect(readGroupName('ሰላም friends')).toBe('ሰላም friends');
    expect(readGroupName('')).toBeNull();
    expect(readGroupName('<script>')).toBeNull();
    expect(readGroupName('x'.repeat(41))).toBeNull();
    expect(readBoardName('')).toBe('');
    expect(readBoardName(' Eleni T. ')).toBe('Eleni T.');
    expect(readBoardName('a/b')).toBeNull();
  });

  it('shows the chosen name, else a username', () => {
    expect(shownName({ boardName: 'Eleni', github: 'gh', leetcode: 'lc', codeforces: 'cf' })).toBe('Eleni');
    expect(shownName({ boardName: '', github: '', leetcode: 'lc', codeforces: 'cf' })).toBe('lc');
    expect(shownName({ boardName: '', github: '', leetcode: '', codeforces: '' })).toBe('Someone');
  });
});

describe('boards', () => {
  it('ranks this week by active days in each person\'s own time zone', async () => {
    const people = [
      person('you', { time_zone: 'Africa/Addis_Ababa', github: 'you-gh' }),
      person('sara'),
      person('abel', { board_name: 'Abel' }),
    ];
    const days = [
      // You: the 16th is today in Addis; 3 active days.
      day('you', '2026-12-16', 1, 0, 2),
      day('you', '2026-12-14', 2),
      day('you', '2026-12-11', 1),
      // Sara: 4 active days, nothing today (the 15th in UTC). The 8th is outside her week.
      day('sara', '2026-12-14', 2),
      day('sara', '2026-12-13', 1),
      day('sara', '2026-12-12', 1),
      day('sara', '2026-12-10', 3),
      day('sara', '2026-12-08', 5),
      // Abel: a saved day with zero counts is not an active day.
      day('abel', '2026-12-15', 0),
      // A day met in the extension (no counts) is an active day.
      day('abel', '2026-12-11', 0, 0, 0, 1),
    ];
    const answer = await buildBoard('g1', people, days, 'you', 'week', NOW);
    expect(answer.rows.map((r) => [r.name, r.place, r.activeDays])).toEqual([
      ['sara-lc', 1, 4],
      ['you-gh', 2, 3],
      ['Abel', 3, 1],
    ]);
    const you = answer.rows.find((r) => r.you)!;
    expect([you.lc, you.cf, you.gh, you.total]).toEqual([1, null, 2, 3]);
    expect(answer.line).toBe('You are 2nd this week. sara-lc is 1 active day ahead. One more day of practice this week catches up.');

    const today = await buildBoard('g1', people, days, 'you', 'today', NOW);
    expect(today.rows[0]!.you).toBe(true);
  });

  it('never shows account ids, only a per-board id', async () => {
    const answer = await buildBoard('g1', [person('secret-user-id', { leetcode: 'tourist' })], [], 'x', 'week', NOW);
    const row = answer.rows[0]!;
    expect(JSON.stringify(answer)).not.toContain('secret-user-id');
    expect(row.id).toBe(await rowId('g1', 'secret-user-id'));
    expect(row.id).not.toBe(await rowId('g2', 'secret-user-id'));
  });
});
