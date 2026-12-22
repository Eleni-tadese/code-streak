import { describe, expect, it } from 'vitest';
import { readHistory } from './sync';
import { restKept, todayView } from './today';
import type { User } from './users';

const TODAY = '2026-12-16';

describe('history from the extension', () => {
  it('accepts past real days and drops kept days that were met anyway', () => {
    const read = readHistory({ done: ['2026-12-15', '2026-12-14', '2026-12-15'], kept: { '2026-12-13': 'freeze', '2026-12-14': 'rest' } }, TODAY);
    expect(read).toEqual({ history: { done: ['2026-12-14', '2026-12-15'], kept: { '2026-12-13': 'freeze' } } });
  });

  it('refuses today, the future, old days, fake days and unknown reasons', () => {
    for (const body of [
      { done: [TODAY] },
      { done: ['2026-12-20'] },
      { done: ['2024-01-01'] },
      { done: ['2026-02-31'] },
      { done: ['16/12/2026'] },
      { kept: { '2026-12-10': 'holiday' } },
      { done: 'yes' },
      [],
    ]) {
      expect(readHistory(body, TODAY)).toHaveProperty('problem');
    }
    expect(readHistory({ done: Array(401).fill('2026-12-15') }, TODAY)).toHaveProperty('problem');
  });
});

describe('one streak with the extension', () => {
  const user = {
    id: 'u', leetcode: 'a', codeforces: '', github: '', lcGoal: 1, cfGoal: 1, ghGoal: 1, ghExclude: '',
    timeZone: 'UTC', restDays: [], checkedAt: '', reminderTimes: [], pushToken: '', lastReminder: '',
    boardName: '', onGlobal: false, githubLogin: '', lcProven: '', cfProven: '', proofSite: '', proofCode: '',
    proofUntil: '', doneDay: '', createdAt: '', updatedAt: '',
  } satisfies User;
  const met = (day: string) => ({ day, lc: 0, cf: 0, gh: 0, done: true, errors: {}, checkedAt: '' });
  const MORNING = new Date('2026-12-16T08:00:00Z');

  it('counts days kept by a freeze in the extension', () => {
    const days = [met('2026-12-13'), met('2026-12-15')];
    // The 14th was missed, so only the 15th counts. A freeze bridges the gap; kept days add no length.
    expect(todayView(user, days, 0, MORNING).streak).toBe(1);
    expect(todayView(user, days, 0, MORNING, { '2026-12-14': 'freeze' }).streak).toBe(2);
  });

  it('keeps past rest weekdays and shows today as a rest day', () => {
    // 2026-12-13 is a Sunday (0) and 2026-12-16 a Wednesday (3).
    const days = [met('2026-12-12'), met('2026-12-14'), met('2026-12-15')];
    const sunday = { ...user, restDays: [0] };
    expect(todayView(user, days, 0, MORNING).streak).toBe(2);
    expect(todayView(sunday, days, 0, MORNING).streak).toBe(3);
    expect(restKept({ '2026-12-12': true }, {}, [0], TODAY)).toEqual({ '2026-12-13': 'rest' });
    expect(todayView({ ...user, restDays: [3] }, days, 0, MORNING).state).toBe('rest');
  });
});
