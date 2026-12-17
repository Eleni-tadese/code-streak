import { describe, expect, it } from 'vitest';
import { goalMet } from './progress';
import { dayIn, startOfDaySeconds, validTimeZone } from './time';
import type { User } from './users';

describe('time zones', () => {
  // 2026-12-10 22:30 UTC is already 2026-12-11 01:30 in Addis Ababa (UTC+3).
  const lateEvening = new Date(Date.UTC(2026, 11, 10, 22, 30));

  it('finds the day in the user’s own time zone', () => {
    expect(dayIn('UTC', lateEvening)).toBe('2026-12-10');
    expect(dayIn('Africa/Addis_Ababa', lateEvening)).toBe('2026-12-11');
    expect(dayIn('America/New_York', lateEvening)).toBe('2026-12-10');
  });

  it('finds the moment that day began', () => {
    expect(startOfDaySeconds('UTC', lateEvening)).toBe(Date.UTC(2026, 11, 10) / 1000);
    // Midnight in Addis Ababa is 21:00 UTC the evening before.
    expect(startOfDaySeconds('Africa/Addis_Ababa', lateEvening)).toBe(Date.UTC(2026, 11, 10, 21) / 1000);
    // New York is UTC-5 in December.
    expect(startOfDaySeconds('America/New_York', lateEvening)).toBe(Date.UTC(2026, 11, 10, 5) / 1000);
  });

  it('handles a day when the clocks change', () => {
    // 8 March 2026: New York moves from UTC-5 to UTC-4 at 2 am; midnight is still UTC-5.
    const afternoon = new Date(Date.UTC(2026, 2, 8, 18));
    expect(startOfDaySeconds('America/New_York', afternoon)).toBe(Date.UTC(2026, 2, 8, 5) / 1000);
  });

  it('accepts only real time zone names', () => {
    expect(validTimeZone('Africa/Addis_Ababa')).toBe(true);
    expect(validTimeZone('UTC')).toBe(true);
    expect(validTimeZone('Mars/Olympus')).toBe(false);
    expect(validTimeZone('')).toBe(false);
  });
});

describe('goalMet', () => {
  const user = {
    leetcode: 'me',
    codeforces: 'me',
    github: '',
    lcGoal: 2,
    cfGoal: 1,
    ghGoal: 1,
  } as User;

  it('needs every site with a username to reach its goal', () => {
    expect(goalMet(user, { lc: 2, cf: 0, gh: 0 })).toBe(false);
    expect(goalMet(user, { lc: 2, cf: 1, gh: 0 })).toBe(true);
  });

  it('is never met without any username', () => {
    expect(goalMet({ ...user, leetcode: '', codeforces: '' }, { lc: 9, cf: 9, gh: 9 })).toBe(false);
  });
});
