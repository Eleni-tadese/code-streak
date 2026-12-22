import { describe, expect, it } from 'vitest';
import type { DayProgress } from './progress';
import { bestStreak, repairedDays, todayView } from './today';
import type { User } from './users';

const user: User = {
  id: 'u1',
  leetcode: 'someone',
  codeforces: 'someone',
  github: '',
  lcGoal: 2,
  cfGoal: 1,
  ghGoal: 1,
  ghExclude: '',
  timeZone: 'UTC',
  restDays: [],
  checkedAt: '',
  reminderTimes: [],
  pushToken: '',
  lastReminder: '',
  boardName: '',
  onGlobal: false,
  githubLogin: '',
  lcProven: '',
  cfProven: '',
  proofSite: '',
  proofCode: '',
  proofUntil: '',
  doneDay: '',
  createdAt: '',
  updatedAt: '',
};

const day = (d: string, lc: number, cf: number): DayProgress => ({
  day: d,
  lc,
  cf,
  gh: 0,
  done: lc >= 2 && cf >= 1,
  errors: {},
  checkedAt: '',
});

// Monday 14 December 2026, 10:00 and 22:00 UTC.
const MORNING = new Date('2026-12-14T10:00:00Z');
const NIGHT = new Date('2026-12-14T22:00:00Z');

describe('server day view', () => {
  it('counts the streak and says what is left', () => {
    const days = [day('2026-12-11', 2, 1), day('2026-12-12', 3, 1), day('2026-12-13', 2, 2), day('2026-12-14', 1, 0)];
    const view = todayView(user, days, 0, MORNING);
    expect(view).toMatchObject({ day: '2026-12-14', state: 'open', mood: 'amber', streak: 3, left: '1 LeetCode and 1 Codeforces' });
    expect(view.message.title + view.message.body).not.toMatch(/[{}]/);
  });

  it('turns red late in the evening and green when done', () => {
    const days = [day('2026-12-13', 2, 1)];
    expect(todayView(user, days, 0, NIGHT).state).toBe('urgent');
    expect(todayView(user, [...days, day('2026-12-14', 2, 1)], 0, NIGHT)).toMatchObject({ state: 'done', mood: 'green', streak: 2 });
  });

  it('offers a repair after one missed day, and remembers a repair from the counts', () => {
    const before = [day('2026-12-11', 2, 1), day('2026-12-12', 2, 1)];
    expect(todayView(user, before, 0, MORNING).state).toBe('repair');

    // 13 December missed, 14 December double: the streak goes on.
    const repaired = [...before, day('2026-12-14', 4, 2)];
    expect(repairedDays(repaired, { lc: 2, cf: 1, gh: 0 })).toEqual({ '2026-12-13': 'repair' });
    expect(todayView(user, repaired, 0, MORNING)).toMatchObject({ state: 'done', streak: 3 });
  });

  it('welcomes back after a real break, with the full goal', () => {
    const view = todayView(user, [day('2026-12-01', 2, 1)], 0, MORNING);
    expect(view.state).toBe('comeback');
    expect(view.left).toBe('2 LeetCode and 1 Codeforces');
  });

  it('finds the longest run', () => {
    const history = { '2026-12-01': true, '2026-12-02': true, '2026-12-03': true, '2026-12-10': true };
    expect(bestStreak(history, {})).toBe(3);
  });

  it('changes the wording with the variant', () => {
    const days = [day('2026-12-13', 2, 1)];
    expect(todayView(user, days, 0, MORNING).message).not.toEqual(todayView(user, days, 1, MORNING).message);
  });
});
