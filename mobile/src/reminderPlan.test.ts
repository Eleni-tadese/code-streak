import { describe, expect, it } from 'vitest';
import { planReminders, repeatTimes } from './reminderPlan';

const me = {
  reminderTimes: ['09:00', '20:00'],
  restDays: [0],
  leetcode: 'a',
  codeforces: 'b',
  github: '',
  lcGoal: 2,
  cfGoal: 1,
  ghGoal: 1,
};
// Tuesday 22 December 2026, 12:00 on the phone's clock.
const NOW = new Date(2026, 11, 22, 12, 0);
const open = { state: 'open' as const, message: { title: '1 left', body: '1 Codeforces left today.' } };

describe('reminders planned on the phone', () => {
  it('plans the rest of today and the next 6 days, leaving out rest days and past times', () => {
    const plan = planReminders(me, open, NOW);
    expect(plan[0]).toMatchObject({ title: '1 left', at: new Date(2026, 11, 22, 20, 0) });
    // Today 20:00 (09:00 has passed), then 2 a day for 6 days minus Sunday 27 December.
    expect(plan).toHaveLength(1 + 2 * 5);
    expect(plan.some((r) => r.at.getDay() === 0)).toBe(false);
    expect(plan[1].body).toBe("Today's goal: 2 LeetCode and 1 Codeforces.");
  });

  it('drops today once the goal is met, and keeps the next days', () => {
    const plan = planReminders(me, { ...open, state: 'done' }, NOW);
    expect(plan.every((r) => r.at.getDate() !== 22)).toBe(true);
    expect(plan).toHaveLength(2 * 5);
  });

  it('gives every reminder its own id', () => {
    const ids = planReminders(me, open, NOW).map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('plans nothing without a username', () => {
    expect(planReminders({ ...me, leetcode: '', codeforces: '' }, open, NOW)).toEqual([]);
  });

  it('adds a reminder every few hours between the two times, without doubles', () => {
    expect(repeatTimes({ every: 3, from: '09:00', until: '20:00' })).toEqual(['09:00', '12:00', '15:00', '18:00']);
    expect(repeatTimes({ every: 1, from: '21:30', until: '22:30' })).toEqual(['21:30', '22:30']);
    expect(repeatTimes(null)).toEqual([]);
    // 20:00 is both a saved time and a repeat time; it comes once.
    const plan = planReminders(me, open, NOW, { every: 2, from: '14:00', until: '20:00' });
    expect(plan.filter((r) => r.at.getDate() === 22).map((r) => r.at.getHours())).toEqual([14, 16, 18, 20]);
  });

  it('plans no repeat reminders once today is done', () => {
    const plan = planReminders(me, { ...open, state: 'done' }, NOW, { every: 1, from: '13:00', until: '22:00' });
    expect(plan.some((r) => r.at.getDate() === 22)).toBe(false);
  });
});
